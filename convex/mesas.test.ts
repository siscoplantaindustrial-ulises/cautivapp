// @vitest-environment edge-runtime
import { createECDH, randomBytes } from "node:crypto";
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { MSG, expectError, expectRejectedUnchanged, setup, type Fixture } from "./_test/access.fixture";
import { cartaDePrueba, pedidos } from "./_test/orders.helper";

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);

type Estado = "pendiente" | "activo" | "rechazado" | "vencido" | "revocado";
type Solicitud = { ok: true; token: string } | { ok: false; motivo: string; mensaje: string };
type MesaListada = {
  _id: Id<"tables">;
  numero: number;
  estado: "libre" | "ocupada";
  sesion: {
    _id: Id<"tableSessions">;
    comensales: number | null;
    referencia: string | null;
    abiertaEn: number;
    dispositivos: number;
  } | null;
};

const api = {
  crearMesas: mut<{ ids: Id<"tables">[] }>("salon:crearMesas"),
  mesas: qry<MesaListada[]>("salon:mesas"),
  setMesaActiva: mut("salon:setMesaActiva"),
  abrir: mut<{ sessionId: Id<"tableSessions"> }>("mesas:abrir"),
  cambiarReferencia: mut<{ referencia: string | null }>("mesas:cambiarReferencia"),
  cerrar: mut("mesas:cerrar"),
  dispositivos: qry<{ _id: Id<"tableAccesses">; estado: string; creadoEn: number }[]>("mesas:dispositivos"),
  revocar: mut("mesas:revocar"),
  permitir: mut("mesas:permitir"),
  porQr: qry<{ numero: number; abierta: boolean } | null>("mesas:porQr"),
  solicitar: mut<Solicitud>("mesas:solicitar"),
  estadoAcceso: qry<{ estado: Estado } | null>("mesas:estadoAcceso"),
  sesion: qry<{ numero: number; sector: string | null; comensales: number | null; abiertaEn: number; clave: string | null } | null>("mesas:sesion"),
};

const AHORA = Date.UTC(2026, 10, 24, 21, 0);
// convex-test stamps each transaction at max(clock, last commit + 1ms), so timestamps drift a few ms from the pinned clock.
const aprox = (n: number) => expect.closeTo(n, -2);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
});
afterEach(() => vi.useRealTimers());

const DISPO_A = "dispositivo-a-0001";
const DISPO_B = "dispositivo-b-0002";
const dispo = (n: number) => `dispositivo-n-${String(n).padStart(4, "0")}`;

/** A bar with tables 3 and 5; returns their QR ids. */
async function salon() {
  const f = await setup();
  const { ids } = await f.as("dueno").mutation(api.crearMesas, { numeros: [3, 5] });
  const qr = await f.t.run(async (ctx) => Promise.all(ids.map(async (id) => (await ctx.db.get(id))!.qrId)));
  return { f, mesa3: ids[0], mesa5: ids[1], qr3: qr[0], qr5: qr[1] };
}

const sesiones = (f: Fixture) => f.t.run((ctx) => ctx.db.query("tableSessions").collect());
const accesos = (f: Fixture) => f.t.run((ctx) => ctx.db.query("tableAccesses").collect());
const avisosDe = (f: Fixture) => f.t.run((ctx) => ctx.db.query("notificationDeliveries").collect());
const auditDe = (f: Fixture, accion: string) =>
  f.t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).filter((r) => r.accion === accion));

/** A device scans the QR of an open table: that alone lets it in. */
async function unido(f: Fixture, qrId: string, dispositivo = DISPO_A) {
  const r = await f.t.mutation(api.solicitar, { qrId, dispositivo });
  if (!r.ok) throw new Error(`entry failed: ${r.mensaje}`);
  return r.token;
}
const estadoDe = async (f: Fixture, qrId: string, token: string) =>
  (await f.t.query(api.estadoAcceso, { qrId, token }))?.estado ?? null;

async function conAvisos() {
  const s = await salon();
  await s.f.t.run(async (ctx) => {
    for (const [n, userId] of Object.values(s.f.users).entries()) {
      const ecdh = createECDH("prime256v1");
      ecdh.generateKeys();
      await ctx.db.insert("pushSubscriptions", {
        userId,
        endpoint: `https://fcm.googleapis.com/fcm/send/${n}`,
        p256dh: ecdh.getPublicKey().toString("base64url"),
        auth: randomBytes(16).toString("base64url"),
        creadoEn: 0,
      });
    }
  });
  return s;
}

describe("S8 R2 + R9: opening a table", () => {
  it("creates an open session with no code at all and marks the table ocupada", async () => {
    const { f, mesa3 } = await salon();
    const r = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 4 });
    expect(Object.keys(r)).toEqual(["sessionId"]);
    const [s] = await sesiones(f);
    expect(s).toMatchObject({
      _id: r.sessionId,
      tableId: mesa3,
      estado: "abierta",
      comensales: 4,
      abiertaPor: f.users.mozo,
      abiertaEn: aprox(AHORA),
    });
    expect(Object.keys(s).filter((k) => /codigo|fallidos|bloqueada/.test(k))).toEqual([]);
    const mesas = await f.as("mozo").query(api.mesas, {});
    expect(mesas.find((m) => m._id === mesa3)).toMatchObject({
      estado: "ocupada",
      sesion: { _id: r.sessionId, comensales: 4, abiertaEn: aprox(AHORA), dispositivos: 0 },
    });
    expect(JSON.stringify(mesas)).not.toContain("bloqueadaHasta");
    expect(mesas.find((m) => m._id !== mesa3)).toMatchObject({ estado: "libre", sesion: null });
    expect(await auditDe(f, "tables.open")).toHaveLength(1);
  });

  it("R9: a table cannot have two open sessions", async () => {
    const { f, mesa3 } = await salon();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    await expectRejectedUnchanged(
      f,
      () => f.as("encargado").mutation(api.abrir, { mesaId: mesa3, comensales: 2 }),
      "CONFLICT",
      "La mesa ya está abierta.",
    );
  });

  it("rejects invalid diner counts, inactive tables and staff without tables.open, changing nothing", async () => {
    const { f, mesa3, mesa5 } = await salon();
    const comensalesMsg = "La cantidad de comensales tiene que ser un entero entre 1 y 50.";
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 0 }), "INVALID_INPUT", comensalesMsg);
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2.5 }), "INVALID_INPUT", comensalesMsg);
    await f.as("dueno").mutation(api.setMesaActiva, { mesaId: mesa5, activa: false });
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 2 }), "INVALID_INPUT", "La mesa no está activa.");
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(api.abrir, { mesaId: mesa3, comensales: 2 }), "FORBIDDEN", MSG.noPermission);
  });

  it("an open table cannot be deactivated", async () => {
    const { f, mesa3 } = await salon();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    await expectRejectedUnchanged(f, () => f.as("dueno").mutation(api.setMesaActiva, { mesaId: mesa3, activa: false }), "CONFLICT", "La mesa está abierta.");
  });
});

describe("S6 RF1 + S7: scanning the QR", () => {
  it("it says whether the table is open", async () => {
    const { f, mesa3, qr3 } = await salon();
    expect(await f.t.query(api.porQr, { qrId: qr3 })).toEqual({ numero: 3, abierta: false });
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    expect(await f.t.query(api.porQr, { qrId: qr3 })).toEqual({ numero: 3, abierta: true });
  });

  it("an unknown QR id or an inactive table is not found", async () => {
    const { f, mesa5, qr5 } = await salon();
    expect(await f.t.query(api.porQr, { qrId: "0".repeat(32) })).toBeNull();
    await f.as("dueno").mutation(api.setMesaActiva, { mesaId: mesa5, activa: false });
    expect(await f.t.query(api.porQr, { qrId: qr5 })).toBeNull();
  });
});

describe("S4 S6 S11: entering by scanning the QR", () => {
  it("scanning an open table gives access at once, with nobody approving; the token is stored hashed and no push is sent", async () => {
    const { f, mesa3, qr3 } = await conAvisos();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const r = await f.t.mutation(api.solicitar, { qrId: qr3, dispositivo: DISPO_A });
    expect(r).toEqual({ ok: true, token: expect.stringMatching(/^[0-9a-f]{64}$/) });
    const token = (r as { token: string }).token;
    const [fila] = await accesos(f);
    expect(fila).toMatchObject({ sessionId, estado: "activo", dispositivo: DISPO_A, creadoEn: aprox(AHORA) });
    expect(fila.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(fila)).not.toContain(token);
    expect(await estadoDe(f, qr3, token)).toBe("activo");
    expect(await f.t.query(api.sesion, { qrId: qr3, token })).toEqual({ numero: 3, sector: null, comensales: 2, abiertaEn: aprox(AHORA), clave: null });
    expect(await avisosDe(f)).toEqual([]);
  });

  it("S19: two devices join the same table, each with its own token", async () => {
    const { f, mesa3, qr3 } = await salon();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const a = await unido(f, qr3, DISPO_A);
    const b = await unido(f, qr3, DISPO_B);
    expect(b).not.toBe(a);
    for (const token of [a, b]) expect(await f.t.query(api.sesion, { qrId: qr3, token })).not.toBeNull();
    expect((await f.as("mozo").query(api.mesas, {})).find((m) => m.numero === 3)?.sesion).toMatchObject({ dispositivos: 2 });
  });

  it("the same device entering again (it lost its token) keeps one live access: the old one becomes vencido", async () => {
    const { f, mesa3, qr3 } = await salon();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const viejo = await unido(f, qr3);
    const nuevo = await unido(f, qr3);
    expect(nuevo).not.toBe(viejo);
    expect(await estadoDe(f, qr3, viejo)).toBe("vencido");
    expect(await f.t.query(api.sesion, { qrId: qr3, token: viejo })).toBeNull();
    expect(await f.t.query(api.sesion, { qrId: qr3, token: nuevo })).not.toBeNull();
    expect((await accesos(f)).map((a) => a.estado).sort()).toEqual(["activo", "vencido"]);
  });

  it("at most 50 devices at once per table: the next one is told to call the waiter and nothing is stored; one already in may re-enter", async () => {
    const { f, mesa3, mesa5, qr3, qr5 } = await salon();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 2 });
    for (let n = 0; n < 50; n++) await unido(f, qr3, dispo(n));
    const antes = await f.snapshot();
    expect(await f.t.mutation(api.solicitar, { qrId: qr3, dispositivo: dispo(50) })).toEqual({
      ok: false,
      motivo: "muchos",
      mensaje: "Hay demasiados celulares en esta mesa; llamá al mozo.",
    });
    expect(await f.snapshot()).toEqual(antes);
    expect(await f.t.mutation(api.solicitar, { qrId: qr3, dispositivo: dispo(0) })).toMatchObject({ ok: true });
    expect(await f.t.mutation(api.solicitar, { qrId: qr5, dispositivo: dispo(50) })).toMatchObject({ ok: true });
  });

  it("invalid input is rejected without storing anything: bad device id → INVALID_INPUT, unknown or inactive table → NOT_FOUND", async () => {
    const { f, mesa3, mesa5, qr3, qr5 } = await salon();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    await expectRejectedUnchanged(f, () => f.t.mutation(api.solicitar, { qrId: qr3, dispositivo: "x" }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => f.t.mutation(api.solicitar, { qrId: "f".repeat(32), dispositivo: DISPO_A }), "NOT_FOUND");
    await expectRejectedUnchanged(f, () => f.t.mutation(api.solicitar, { qrId: "no-es-un-qr", dispositivo: DISPO_A }), "NOT_FOUND");
    await f.as("dueno").mutation(api.setMesaActiva, { mesaId: mesa5, activa: false });
    await expectRejectedUnchanged(f, () => f.t.mutation(api.solicitar, { qrId: qr5, dispositivo: DISPO_A }), "NOT_FOUND");
  });

});

describe("R15: the key of a table with consumption", () => {
  const claveDe = qry<string | null>("mesas:clave");
  const enviar = mut<{ id: Id<"orders"> }>("comandas:enviar");

  /** Table 3 opened by phone A, with one flan sent by the waiter; `clave` as phone A reads it. */
  async function conConsumo() {
    const s = await salon();
    const c = await cartaDePrueba(s.f);
    const token = await unido(s.f, s.qr3, DISPO_A);
    await s.f.as("mozo").mutation(enviar, { mesaId: s.mesa3, clave: "comanda-clave-00001", items: [{ productId: c.flan, opciones: [], cantidad: 1 }] });
    const clave = (await s.f.t.query(api.sesion, { qrId: s.qr3, token }))!.clave!;
    const sessionId = (await sesiones(s.f))[0]._id;
    const probar = (dispositivo: string, escrita?: string) =>
      s.f.t.mutation(api.solicitar, { qrId: s.qr3, dispositivo, ...(escrita !== undefined ? { clave: escrita } : {}) });
    return { ...s, token, clave, sessionId, probar };
  }

  it("is 5 letters and numbers without look-alikes, shown to the diners inside and the waiter only", async () => {
    const { f, clave, sessionId, probar } = await conConsumo();
    expect(clave).toMatch(/^[2-9A-HJKMNP-Z]{5}$/);
    expect(await f.as("mozo").query(claveDe, { sessionId })).toBe(clave);
    await expect(f.as("cocina").query(claveDe, { sessionId })).rejects.toThrow();
    expect(JSON.stringify(await probar(DISPO_B))).not.toContain(clave);
    expect(JSON.stringify(await f.t.run((ctx) => ctx.db.query("auditLog").collect()))).not.toContain(clave);
  });

  it("without consumption nobody is asked for it", async () => {
    const { f, qr3 } = await salon();
    const token = await unido(f, qr3, DISPO_A);
    expect((await f.t.query(api.sesion, { qrId: qr3, token }))!.clave).toBeNull();
    await unido(f, qr3, DISPO_B);
  });

  it("a new device needs it, in any case and with spaces; a wrong one stays out", async () => {
    const { clave, probar } = await conConsumo();
    expect(await probar(DISPO_B)).toMatchObject({ ok: false, motivo: "clave" });
    expect(await probar(DISPO_B, "00000")).toMatchObject({ ok: false, motivo: "clave_incorrecta" });
    expect(await probar(DISPO_B, ` ${clave.slice(0, 2).toLowerCase()} ${clave.slice(2)}`)).toMatchObject({ ok: true });
  });

  it("a device that was already in this session comes back without it", async () => {
    const { probar } = await conConsumo();
    expect(await probar(DISPO_A)).toMatchObject({ ok: true });
  });

  it("30 wrong keys lock new devices for 10 minutes, even with the right one; asking without a key does not count", async () => {
    const { f, qr3, token, clave, probar } = await conConsumo();
    await probar(DISPO_B);
    for (let n = 0; n < 30; n++) expect(await probar(dispo(n), "00000")).toMatchObject({ motivo: "clave_incorrecta" });
    expect(await probar(DISPO_B, clave)).toMatchObject({ ok: false, motivo: "clave_bloqueada" });
    expect(await f.t.query(api.sesion, { qrId: qr3, token })).not.toBeNull(); // whoever is in stays in
    vi.setSystemTime(AHORA + 11 * 60_000);
    expect(await probar(DISPO_B, clave)).toMatchObject({ ok: true });
  });

  it("revoking a device changes the key, so clearing the browser does not bring it back; closing erases it", async () => {
    const { f, clave, sessionId, probar } = await conConsumo();
    await probar(DISPO_B, clave);
    const accesoId = (await accesos(f)).find((a) => a.dispositivo === DISPO_B)!._id;
    await f.as("mozo").mutation(api.revocar, { accesoId });
    expect(await probar(dispo(1), clave)).toMatchObject({ ok: false, motivo: "clave_incorrecta" });
    expect(await probar(dispo(1), (await f.as("mozo").query(claveDe, { sessionId }))!)).toMatchObject({ ok: true });
    await f.as("mozo").mutation(api.cerrar, { sessionId, motivo: "fin" });
    expect((await sesiones(f))[0].clave).toBeUndefined();
    expect(await f.as("mozo").query(claveDe, { sessionId })).toBeNull();
  });

  it("a session opened before the key existed gets one the first time it is needed", async () => {
    const { f, sessionId, probar } = await conConsumo();
    await f.t.run((ctx) => ctx.db.patch(sessionId, { clave: undefined }));
    expect(await probar(DISPO_B)).toMatchObject({ ok: false, motivo: "clave" });
    expect(await probar(DISPO_B, (await f.as("mozo").query(claveDe, { sessionId }))!)).toMatchObject({ ok: true });
  });
});

describe("ADR-003 (29/12/2026): scanning a free table opens it", () => {
  const llamar = mut<{ ok: boolean }>("llamados:crear");
  const crearPersona = mut("personas:crearComensal");
  const dividir = mut("pagosMesa:dividir");
  const cambiarComensales = mut("mesas:cambiarComensales");

  it("the diner is in at once and can call the waiter; the staff sees it ocupada with no comensales, audited with no user", async () => {
    const { f, qr3 } = await salon();
    const token = await unido(f, qr3);
    expect(await f.t.query(api.sesion, { qrId: qr3, token })).toEqual({ numero: 3, sector: null, comensales: null, abiertaEn: aprox(AHORA), clave: null });
    expect(await f.t.mutation(llamar, { qrId: qr3, token, motivo: "quiero_pedir" })).toMatchObject({ ok: true });
    expect((await f.as("mozo").query(api.mesas, {})).find((m) => m.numero === 3)).toMatchObject({
      estado: "ocupada",
      sesion: { comensales: null, dispositivos: 1, llamados: 1 },
    });
    const [fila] = await auditDe(f, "tables.open");
    expect(fila.userId).toBeUndefined();
  });

  it("a second phone joins the same session (R9)", async () => {
    const { f, qr3 } = await salon();
    await unido(f, qr3, DISPO_A);
    await unido(f, qr3, DISPO_B);
    expect(await sesiones(f)).toHaveLength(1);
  });

  it("without the count, names and equal parts are not limited by it; once set, it limits them", async () => {
    const { f, mesa3, qr3 } = await salon();
    const token = await unido(f, qr3);
    for (const nombre of ["Ana", "Beto", "Caro"]) await f.t.mutation(crearPersona, { qrId: qr3, token, nombre });
    await f.t.mutation(dividir, { qrId: qr3, token, partes: 3 });
    await expect(f.t.mutation(dividir, { qrId: qr3, token, partes: 31 })).rejects.toThrow();
    await f.as("mozo").mutation(cambiarComensales, { mesaId: mesa3, comensales: 3 });
    await expect(f.t.mutation(crearPersona, { qrId: qr3, token, nombre: "Dani" })).rejects.toThrow();
  });

  it("a waiter opening it takes it over, keeping the phones and never below the names loaded; the next waiter is rejected", async () => {
    const { f, mesa3, qr3 } = await salon();
    const token = await unido(f, qr3);
    for (const nombre of ["Ana", "Beto", "Caro"]) await f.t.mutation(crearPersona, { qrId: qr3, token, nombre });
    const [antes] = await sesiones(f);
    const args = { mesaId: mesa3, comensales: 2, referencia: "Cordero", clave: "apertura-clave-0001" };
    expect(await f.as("mozo").mutation(api.abrir, args)).toEqual({ sessionId: antes._id });
    expect(await f.as("mozo").mutation(api.abrir, args)).toEqual({ sessionId: antes._id }); // a retry
    expect(await sesiones(f)).toEqual([expect.objectContaining({ comensales: 3, referencia: "Cordero", abiertaPor: f.users.mozo, abiertaEn: antes.abiertaEn })]);
    expect(await estadoDe(f, qr3, token)).toBe("activo");
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(api.abrir, { mesaId: mesa3, comensales: 2 }), "CONFLICT", "La mesa ya está abierta.");
  });

  it("the waiter may open without the count too", async () => {
    const { f, mesa3 } = await salon();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3 });
    const [s] = await sesiones(f);
    expect(s.comensales).toBeUndefined();
    expect(s.abiertaPor).toBe(f.users.mozo);
  });

  it("after closing, scanning again starts blank: nothing of the previous seating", async () => {
    const { f, qr3 } = await salon();
    const viejo = await unido(f, qr3);
    await f.t.mutation(crearPersona, { qrId: qr3, token: viejo, nombre: "Ana" });
    const [previa] = await sesiones(f);
    await f.as("mozo").mutation(api.cerrar, { sessionId: previa._id });
    const nuevo = await unido(f, qr3, DISPO_A);
    expect(await f.t.query(api.sesion, { qrId: qr3, token: viejo })).toBeNull();
    const cuenta = await f.t.query(qry<{ items: unknown[] }>("mesas:cuenta"), { qrId: qr3, token: nuevo });
    expect(cuenta.items).toEqual([]);
    expect(JSON.stringify(cuenta)).not.toMatch(/Ana|Persona 1/);
  });
});

describe("S6 RF3 + S12: devices and revocation", () => {
  it("a revoked device is out and scanning again does not let it back in, until the waiter allows it", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const a = await unido(f, qr3, DISPO_A);
    const b = await unido(f, qr3, DISPO_B);
    const lista = await f.as("mozo").query(api.dispositivos, { sessionId });
    expect(lista.map((d) => [d.estado, d.creadoEn])).toEqual([
      ["activo", aprox(AHORA)],
      ["activo", aprox(AHORA)],
    ]);
    expect(JSON.stringify(lista)).not.toMatch(/tokenHash|dispositivo-/);
    const accesoId = (await accesos(f)).find((x) => x.dispositivo === DISPO_A)!._id;
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.permitir, { accesoId }), "INVALID_TRANSITION", "Ese dispositivo no está revocado.");
    await f.as("mozo").mutation(api.revocar, { accesoId });
    expect(await f.t.query(api.sesion, { qrId: qr3, token: a })).toBeNull();
    expect(await estadoDe(f, qr3, a)).toBe("revocado");
    expect(await f.t.query(api.sesion, { qrId: qr3, token: b })).not.toBeNull();
    expect(await auditDe(f, "tables.revokeAccess")).toHaveLength(1);
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.revocar, { accesoId }), "INVALID_TRANSITION", "Ese acceso ya no está activo.");
    await expectRejectedUnchanged(f, () => f.as("cocina").query(api.dispositivos, { sessionId }), "FORBIDDEN", MSG.noPermission);

    const antes = await f.snapshot();
    expect(await f.t.mutation(api.solicitar, { qrId: qr3, dispositivo: DISPO_A })).toMatchObject({ ok: false, motivo: "revocado" });
    expect(await f.snapshot()).toEqual(antes);
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(api.permitir, { accesoId }), "FORBIDDEN", MSG.noPermission);
    await f.as("mozo").mutation(api.permitir, { accesoId });
    expect(await f.t.query(api.sesion, { qrId: qr3, token: a })).toBeNull(); // the old token stays dead
    expect(await f.t.query(api.sesion, { qrId: qr3, token: await unido(f, qr3, DISPO_A) })).not.toBeNull();
    const filas = await auditDe(f, "tables.acceptAccess");
    expect(filas).toHaveLength(1);
    expect(JSON.stringify(filas[0])).not.toMatch(/tokenHash|dispositivo-/);
  });
});

describe("S12 R7 + S14 R10: closing", () => {
  it("closing frees the table and expires its accesses", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const token = await unido(f, qr3);
    await f.as("mozo").mutation(api.cerrar, { sessionId });
    expect((await sesiones(f))[0]).toMatchObject({ estado: "cerrada", cerradaPor: f.users.mozo, cerradaEn: aprox(AHORA) });
    expect(await estadoDe(f, qr3, token)).toBe("vencido");
    expect(await f.t.query(api.sesion, { qrId: qr3, token })).toBeNull();
    expect(await f.t.query(api.porQr, { qrId: qr3 })).toEqual({ numero: 3, abierta: false });
    expect((await f.as("mozo").query(api.mesas, {})).find((m) => m.numero === 3)).toMatchObject({ estado: "libre", sesion: null });
    expect(await auditDe(f, "tables.close")).toHaveLength(1);
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.cerrar, { sessionId }), "INVALID_TRANSITION", "La mesa ya está cerrada.");
    // The table can be opened again with a new session.
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 3 });
    expect(await sesiones(f)).toHaveLength(2);
  });

  it("a table with saldo needs a motivo to close; a fully paid or cancelled one does not", async () => {
    const { f, mesa3 } = await salon();
    const c = await cartaDePrueba(f);
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const nuevoPedido = async () =>
      (await f.as("mozo").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.flan, opciones: [], cantidad: 1 }] })).id;
    const orderId = await nuevoPedido();
    await f.t.run((ctx) => ctx.db.patch(orderId, { sessionId }));
    // Consumed (listo) items are real balance; unprepared ones are voided on close (S7).
    await f.t.run(async (ctx) => {
      for (const i of await ctx.db.query("orderItems").collect()) await ctx.db.patch(i._id, { estadoPreparacion: "listo" });
    });
    const motivoMsg = "La mesa tiene saldo pendiente: indicá el motivo para cerrarla.";
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.cerrar, { sessionId }), "INVALID_INPUT", motivoMsg);
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.cerrar, { sessionId, motivo: "   " }), "INVALID_INPUT", motivoMsg);
    await f.as("mozo").mutation(api.cerrar, { sessionId, motivo: "Se fueron sin pagar" });
    const [row] = await auditDe(f, "tables.close");
    expect(row.motivo).toBe("Se fueron sin pagar");

    const otra = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const pagado = await nuevoPedido();
    const cancelado = await nuevoPedido();
    await f.t.run(async (ctx) => {
      await ctx.db.patch(pagado, { sessionId: otra.sessionId });
      await ctx.db.patch(cancelado, { sessionId: otra.sessionId, estado: "cancelado", motivoCancelacion: "error" });
      await ctx.db.insert("payments", {
        orderId: pagado,
        monto: 300000, // the whole flan: R10 now looks at the session saldo
        moneda: "ARS",
        medio: "efectivo",
        estado: "approved",
        idempotencyKey: "k1",
        creadoEn: AHORA,
        actualizadoEn: AHORA,
      });
    });
    await f.as("mozo").mutation(api.cerrar, { sessionId: otra.sessionId });
  });

  it("closing needs tables.close", async () => {
    const { f, mesa3 } = await salon();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(api.cerrar, { sessionId }), "FORBIDDEN", MSG.noPermission);
  });
});

describe("S13 R8: no session data without a valid access", () => {
  it("S19: the access of table 3 used to read table 5 is not found", async () => {
    const { f, mesa3, mesa5, qr3, qr5 } = await salon();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 6 });
    const token = await unido(f, qr3);
    expect(await f.t.query(api.sesion, { qrId: qr5, token })).toBeNull();
    expect(await f.t.query(api.estadoAcceso, { qrId: qr5, token })).toBeNull();
    expect(await f.t.query(api.sesion, { qrId: qr3, token: "0".repeat(64) })).toBeNull();
    expect(await f.t.query(api.sesion, { qrId: qr3, token: "" })).toBeNull();
    expect(await f.t.query(api.estadoAcceso, { qrId: qr3, token: "0".repeat(64) })).toBeNull();
    expect(await f.t.query(api.estadoAcceso, { qrId: qr3, token: "malformado" })).toBeNull();
    expect(await f.t.query(api.estadoAcceso, { qrId: "no-es-un-qr", token })).toBeNull();
  });

  it("an access of a closed session is rejected even if the table is open again", async () => {
    const { f, mesa3, qr3 } = await salon();
    const primera = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const token = await unido(f, qr3);
    await f.as("mozo").mutation(api.cerrar, { sessionId: primera.sessionId });
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    expect(await f.t.query(api.sesion, { qrId: qr3, token })).toBeNull();
    expect(await estadoDe(f, qr3, token)).toBe("vencido");
  });

  it("estadoAcceso returns only the state, and staff queries never return tokens, hashes or devices", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const token = await unido(f, qr3);
    expect(await f.t.query(api.estadoAcceso, { qrId: qr3, token })).toEqual({ estado: "activo" });
    const [s] = await accesos(f);
    const vistas = JSON.stringify([
      await f.as("mozo").query(api.mesas, {}),
      await f.as("mozo").query(api.dispositivos, { sessionId }),
    ]);
    expect(vistas).not.toContain(s.tokenHash);
    expect(vistas).not.toContain(token);
    await expectError(f.as("cocina").query(api.mesas, {}), "FORBIDDEN", MSG.noPermission);
  });
});

describe("referencia de la mesa", () => {
  it("se carga al abrir (recortada), se ve en la lista de mesas y queda auditada", async () => {
    const { f, mesa3 } = await salon();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2, referencia: "  Cordero  " });
    const m = (await f.as("mozo").query(api.mesas, {})).find((x) => x._id === mesa3)!;
    expect(m.sesion?.referencia).toBe("Cordero");
    expect((await auditDe(f, "tables.open"))[0].despues).toMatchObject({ referencia: "Cordero" });
  });

  it("es opcional: sin referencia o en blanco la mesa queda sin ella", async () => {
    const { f, mesa3, mesa5 } = await salon();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 2, referencia: "   " });
    const filas = await f.as("mozo").query(api.mesas, {});
    expect(filas.map((x) => x.sesion?.referencia)).toEqual([null, null]);
    expect((await sesiones(f)).some((s) => "referencia" in s)).toBe(false);
  });

  it("se cambia y se quita con la mesa abierta, auditado con el estado anterior", async () => {
    const { f, mesa3 } = await salon();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    expect(await f.as("mozo").mutation(api.cambiarReferencia, { mesaId: mesa3, referencia: "Cordero" })).toEqual({ referencia: "Cordero" });
    expect(await f.as("mozo").mutation(api.cambiarReferencia, { mesaId: mesa3, referencia: "" })).toEqual({ referencia: null });
    expect((await sesiones(f))[0]).not.toHaveProperty("referencia");
    const auditoria = await auditDe(f, "tables.open");
    expect(auditoria[1].despues).toMatchObject({ referencia: "Cordero" });
    expect(auditoria[2].antes).toMatchObject({ referencia: "Cordero" });
  });

  it("rechaza una referencia de más de 40 caracteres, sin mesa abierta o sin permiso, sin cambiar nada", async () => {
    const { f, mesa3, mesa5 } = await salon();
    const larga = "x".repeat(41);
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.cambiarReferencia, { mesaId: mesa3, referencia: larga }), "INVALID_INPUT", "La referencia no puede superar los 40 caracteres.");
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 2, referencia: larga }), "INVALID_INPUT", "La referencia no puede superar los 40 caracteres.");
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.cambiarReferencia, { mesaId: mesa5, referencia: "Ana" }), "CONFLICT", "La mesa no está abierta.");
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(api.cambiarReferencia, { mesaId: mesa3, referencia: "Ana" }), "FORBIDDEN", MSG.noPermission);
  });
});
