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
type Solicitud = { ok: true; token: string } | { ok: false; motivo: "sin_sesion" | "muchos"; mensaje: string };
type MesaListada = {
  _id: Id<"tables">;
  numero: number;
  estado: "libre" | "ocupada";
  sesion: {
    _id: Id<"tableSessions">;
    comensales: number;
    referencia: string | null;
    abiertaEn: number;
    dispositivos: number;
    pendientes: number;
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
  solicitudes: qry<{ _id: Id<"tableAccesses">; solicitadoEn: number }[]>("mesas:solicitudes"),
  aceptar: mut("mesas:aceptar"),
  rechazar: mut("mesas:rechazar"),
  porQr: qry<{ numero: number; abierta: boolean } | null>("mesas:porQr"),
  solicitar: mut<Solicitud>("mesas:solicitar"),
  estadoAcceso: qry<{ estado: Estado } | null>("mesas:estadoAcceso"),
  sesion: qry<{ numero: number; sector: string | null; comensales: number; abiertaEn: number } | null>("mesas:sesion"),
};

const AHORA = Date.UTC(2026, 10, 24, 21, 0);
const MIN = 60_000;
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

async function pedido(f: Fixture, qrId: string, dispositivo = DISPO_A) {
  const r = await f.t.mutation(api.solicitar, { qrId, dispositivo });
  if (!r.ok) throw new Error(`request failed: ${r.mensaje}`);
  return r.token;
}
/** The pending request id of this device in this session. */
async function idDe(f: Fixture, sessionId: Id<"tableSessions">, dispositivo: string) {
  const fila = (await accesos(f)).find(
    (a) => a.sessionId === sessionId && a.dispositivo === dispositivo && a.estado === "pendiente",
  );
  return fila!._id;
}
/** A device requests entry and a waiter accepts it. */
async function unido(
  f: Fixture,
  qrId: string,
  sessionId: Id<"tableSessions">,
  dispositivo = DISPO_A,
  rol: "mozo" | "encargado" = "mozo",
) {
  const token = await pedido(f, qrId, dispositivo);
  await f.as(rol).mutation(api.aceptar, { accesoId: await idDe(f, sessionId, dispositivo) });
  return token;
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
      sesion: { _id: r.sessionId, comensales: 4, abiertaEn: aprox(AHORA), dispositivos: 0, pendientes: 0 },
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
  it("without an open session it says so (the page sends the diner to the carta); with one it can request entry", async () => {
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

describe("S4 S6 S9 S11 S17: entry request and acceptance", () => {
  it("a request creates a pendiente access stored hashed; the token reads no session until accepted", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const r = await f.t.mutation(api.solicitar, { qrId: qr3, dispositivo: DISPO_A });
    expect(r).toEqual({ ok: true, token: expect.stringMatching(/^[0-9a-f]{64}$/) });
    const token = (r as { token: string }).token;
    const [fila] = await accesos(f);
    expect(fila).toMatchObject({ sessionId, estado: "pendiente", dispositivo: DISPO_A, creadoEn: aprox(AHORA) });
    expect(fila.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(fila)).not.toContain(token);
    expect(await f.t.query(api.estadoAcceso, { qrId: qr3, token })).toEqual({ estado: "pendiente" });
    expect(await f.t.query(api.sesion, { qrId: qr3, token })).toBeNull();
    const mesa = (await f.as("mozo").query(api.mesas, {})).find((m) => m.numero === 3);
    expect(mesa?.sesion).toMatchObject({ dispositivos: 0, pendientes: 1 });
  });

  it("S19: two devices join the same table after acceptance, each with its own token", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const a = await unido(f, qr3, sessionId, DISPO_A);
    const b = await unido(f, qr3, sessionId, DISPO_B);
    expect(b).not.toBe(a);
    for (const fila of await accesos(f)) {
      expect(fila).toMatchObject({ estado: "activo", resueltoPor: f.users.mozo, resueltoEn: aprox(AHORA) });
    }
    for (const token of [a, b]) {
      expect(await estadoDe(f, qr3, token)).toBe("activo");
      expect(await f.t.query(api.sesion, { qrId: qr3, token })).toEqual({
        numero: 3,
        sector: null,
        comensales: 2,
        abiertaEn: aprox(AHORA),
      });
    }
    expect((await f.as("mozo").query(api.mesas, {})).find((m) => m.numero === 3)?.sesion).toMatchObject({
      dispositivos: 2,
      pendientes: 0,
    });
  });

  it("S9: any member with tables.open accepts, not only the opener; audited without token, hash or device", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const token = await unido(f, qr3, sessionId, DISPO_A, "encargado");
    expect(await f.t.query(api.sesion, { qrId: qr3, token })).not.toBeNull();
    const [fila] = await accesos(f);
    expect(fila.resueltoPor).toBe(f.users.encargado);
    const filas = await auditDe(f, "tables.acceptAccess");
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ entidad: "tableAccesses", entidadId: fila._id, userId: f.users.encargado });
    expect(JSON.stringify(filas[0])).not.toContain(token);
    expect(JSON.stringify(filas[0])).not.toContain(fila.tokenHash);
    expect(JSON.stringify(filas[0])).not.toContain(DISPO_A);
  });

  it("S9: staff without tables.open cannot accept, reject or list requests, and nothing changes", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    await pedido(f, qr3);
    const accesoId = await idDe(f, sessionId, DISPO_A);
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(api.aceptar, { accesoId }), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(api.rechazar, { accesoId }), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(f, () => f.as("cocina").query(api.solicitudes, { sessionId }), "FORBIDDEN", MSG.noPermission);
  });

  it("S10: the waiter lists pending requests (no token, hash or device) and a resolved one leaves the list", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    await pedido(f, qr3, DISPO_A);
    await pedido(f, qr3, DISPO_B);
    const lista = await f.as("encargado").query(api.solicitudes, { sessionId });
    expect(lista).toHaveLength(2);
    expect(lista[0]).toEqual({ _id: expect.any(String), solicitadoEn: aprox(AHORA) });
    expect(JSON.stringify(lista)).not.toMatch(/tokenHash|dispositivo-/);
    await f.as("mozo").mutation(api.aceptar, { accesoId: lista[0]._id });
    expect(await f.as("mozo").query(api.solicitudes, { sessionId })).toHaveLength(1);
  });

  it("rejecting leaves the access rechazado: it cannot read the session; audited without token or hash", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const token = await pedido(f, qr3);
    const accesoId = await idDe(f, sessionId, DISPO_A);
    await f.as("encargado").mutation(api.rechazar, { accesoId });
    const [fila] = await accesos(f);
    expect(fila).toMatchObject({ estado: "rechazado", resueltoPor: f.users.encargado, resueltoEn: aprox(AHORA) });
    expect(await estadoDe(f, qr3, token)).toBe("rechazado");
    expect(await f.t.query(api.sesion, { qrId: qr3, token })).toBeNull();
    const filas = await auditDe(f, "tables.rejectAccess");
    expect(filas).toHaveLength(1);
    expect(JSON.stringify(filas[0])).not.toContain(token);
    expect(JSON.stringify(filas[0])).not.toContain(fila.tokenHash);
  });

  it("accepting or rejecting a request that is not pending is INVALID_TRANSITION and changes nothing", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    await unido(f, qr3, sessionId, DISPO_A);
    await pedido(f, qr3, DISPO_B);
    const aceptado = (await accesos(f)).find((a) => a.dispositivo === DISPO_A)!._id;
    const rechazado = await idDe(f, sessionId, DISPO_B);
    await f.as("mozo").mutation(api.rechazar, { accesoId: rechazado });
    const msg = "Ese pedido ya no está pendiente.";
    for (const accesoId of [aceptado, rechazado]) {
      await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.aceptar, { accesoId }), "INVALID_TRANSITION", msg);
      await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.rechazar, { accesoId }), "INVALID_TRANSITION", msg);
    }
  });

  it("a device that already has an active access may ask again; accepting the new request revokes the old access", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const viejo = await unido(f, qr3, sessionId, DISPO_A);
    // Decision: the old access stays valid until the new request is accepted (the device may
    // have lost its localStorage token; it must not get stuck).
    const nuevo = await pedido(f, qr3, DISPO_A);
    expect(await f.t.query(api.sesion, { qrId: qr3, token: viejo })).not.toBeNull();
    await f.as("mozo").mutation(api.aceptar, { accesoId: await idDe(f, sessionId, DISPO_A) });
    expect(await f.t.query(api.sesion, { qrId: qr3, token: viejo })).toBeNull();
    expect(await estadoDe(f, qr3, viejo)).toBe("revocado");
    expect(await f.t.query(api.sesion, { qrId: qr3, token: nuevo })).not.toBeNull();
    expect((await f.as("mozo").query(api.dispositivos, { sessionId })).map((d) => d.estado).sort()).toEqual(["activo", "revocado"]);
  });
});

describe("S15 L12: limits on entry requests", () => {
  it("scanning again from the same device keeps one pending request: the old one becomes vencido", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const primero = await pedido(f, qr3);
    const segundo = await pedido(f, qr3);
    expect(segundo).not.toBe(primero);
    expect(await estadoDe(f, qr3, primero)).toBe("vencido");
    expect(await estadoDe(f, qr3, segundo)).toBe("pendiente");
    expect(await f.as("mozo").query(api.solicitudes, { sessionId })).toHaveLength(1);
    expect((await accesos(f)).map((a) => a.estado).sort()).toEqual(["pendiente", "vencido"]);
  });

  it("at most 10 pending requests per session: the 11th gets the call-the-waiter message and nothing is stored", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    for (let n = 0; n < 10; n++) await pedido(f, qr3, dispo(n));
    const antes = await f.snapshot();
    expect(await f.t.mutation(api.solicitar, { qrId: qr3, dispositivo: dispo(10) })).toEqual({
      ok: false,
      motivo: "muchos",
      mensaje: "Hay muchos pedidos de ingreso; llamá al mozo.",
    });
    expect(await f.snapshot()).toEqual(antes);
    // A device that already has a pending request replaces it, so the cap does not block it.
    expect(await f.t.mutation(api.solicitar, { qrId: qr3, dispositivo: dispo(0) })).toMatchObject({ ok: true });
    expect(await f.as("mozo").query(api.solicitudes, { sessionId })).toHaveLength(10);
    // Resolving one frees a slot.
    const [primera] = await f.as("mozo").query(api.solicitudes, { sessionId });
    await f.as("mozo").mutation(api.rechazar, { accesoId: primera._id });
    expect(await f.t.mutation(api.solicitar, { qrId: qr3, dispositivo: dispo(10) })).toMatchObject({ ok: true });
  });

  it("expired requests do not count toward the cap, and another table has its own cap", async () => {
    const { f, mesa3, mesa5, qr3, qr5 } = await salon();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 2 });
    for (let n = 0; n < 10; n++) await pedido(f, qr3, dispo(n));
    expect(await f.t.mutation(api.solicitar, { qrId: qr5, dispositivo: dispo(10) })).toMatchObject({ ok: true });
    vi.setSystemTime(AHORA + 10 * MIN + 1000);
    expect(await f.t.mutation(api.solicitar, { qrId: qr3, dispositivo: dispo(11) })).toMatchObject({ ok: true });
  });

  it("a pending request expires after 10 minutes: it reads vencido, is not listed and cannot be accepted", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const token = await pedido(f, qr3);
    const accesoId = await idDe(f, sessionId, DISPO_A);
    const creadoEn = (await accesos(f))[0].creadoEn;
    vi.setSystemTime(creadoEn + 10 * MIN - 1);
    expect(await estadoDe(f, qr3, token)).toBe("pendiente");
    expect(await f.as("mozo").query(api.solicitudes, { sessionId })).toHaveLength(1);
    vi.setSystemTime(creadoEn + 10 * MIN);
    expect(await estadoDe(f, qr3, token)).toBe("vencido");
    expect(await f.t.query(api.sesion, { qrId: qr3, token })).toBeNull();
    expect(await f.as("mozo").query(api.solicitudes, { sessionId })).toEqual([]);
    expect((await f.as("mozo").query(api.mesas, {})).find((m) => m.numero === 3)?.sesion?.pendientes).toBe(0);
    const msg = "Ese pedido ya no está pendiente.";
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.aceptar, { accesoId }), "INVALID_TRANSITION", msg);
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.rechazar, { accesoId }), "INVALID_TRANSITION", msg);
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

  it("a table without an open session answers sin_sesion and stores nothing", async () => {
    const { f, qr3 } = await conAvisos();
    const antes = await f.snapshot();
    expect(await f.t.mutation(api.solicitar, { qrId: qr3, dispositivo: DISPO_A })).toEqual({
      ok: false,
      motivo: "sin_sesion",
      mensaje: "La mesa no está abierta.",
    });
    expect(await f.snapshot()).toEqual(antes);
    expect(await avisosDe(f)).toEqual([]);
  });
});

describe("S10 L12: push to the waiter who opened the table", () => {
  it("only the opener is notified, with the table number only, at most once per table per minute", async () => {
    const { f, mesa3, mesa5, qr3, qr5 } = await conAvisos();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    await f.as("encargado").mutation(api.abrir, { mesaId: mesa5, comensales: 2 });
    await pedido(f, qr3, DISPO_A);
    await pedido(f, qr3, DISPO_B);
    const tras1 = await avisosDe(f);
    expect(tras1.map((a) => a.userId)).toEqual([f.users.mozo]);
    expect(tras1[0].clave).toMatch(/^mesa\.ingreso:/);
    expect(JSON.stringify(tras1[0])).not.toMatch(/dispositivo-|[0-9a-f]{32}/);
    // Another table has its own throttle and notifies its own opener.
    await pedido(f, qr5, DISPO_A);
    expect((await avisosDe(f)).map((a) => a.userId).sort()).toEqual([f.users.mozo, f.users.encargado].sort());
    // Next minute window: notified again.
    vi.setSystemTime(AHORA + 61_000);
    await pedido(f, qr3, dispo(7));
    expect((await avisosDe(f)).filter((a) => a.userId === f.users.mozo)).toHaveLength(2);
  });

  it("a request refused by the cap does not notify", async () => {
    const { f, mesa3, qr3 } = await conAvisos();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    for (let n = 0; n < 10; n++) await pedido(f, qr3, dispo(n));
    vi.setSystemTime(AHORA + 2 * MIN);
    const antes = (await avisosDe(f)).length;
    expect(await f.t.mutation(api.solicitar, { qrId: qr3, dispositivo: dispo(10) })).toMatchObject({ ok: false, motivo: "muchos" });
    expect((await avisosDe(f)).length).toBe(antes);
  });
});

describe("S6 RF3 + S12: devices and revocation", () => {
  it("the waiter sees devices and requests with their state and revokes one; the revoked token no longer reads the session", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const a = await unido(f, qr3, sessionId, DISPO_A);
    const b = await unido(f, qr3, sessionId, DISPO_B);
    await pedido(f, qr3, dispo(1));
    const lista = await f.as("mozo").query(api.dispositivos, { sessionId });
    expect(lista.map((d) => [d.estado, d.creadoEn])).toEqual([
      ["activo", aprox(AHORA)],
      ["activo", aprox(AHORA)],
      ["pendiente", aprox(AHORA)],
    ]);
    expect(JSON.stringify(lista)).not.toMatch(/tokenHash|dispositivo-/);
    const fila = (await accesos(f)).find((x) => x.dispositivo === DISPO_A)!;
    await f.as("mozo").mutation(api.revocar, { accesoId: fila._id });
    expect(await f.t.query(api.sesion, { qrId: qr3, token: a })).toBeNull();
    expect(await estadoDe(f, qr3, a)).toBe("revocado");
    expect(await f.t.query(api.sesion, { qrId: qr3, token: b })).not.toBeNull();
    expect(await auditDe(f, "tables.revokeAccess")).toHaveLength(1);
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.revocar, { accesoId: fila._id }), "INVALID_TRANSITION", "Ese acceso ya no está activo.");
    await expectRejectedUnchanged(f, () => f.as("cocina").query(api.dispositivos, { sessionId }), "FORBIDDEN", MSG.noPermission);
  });
});

describe("S12 R7 + S14 R10: closing", () => {
  it("closing frees the table, expires active and pending accesses and rejects them afterwards", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const token = await unido(f, qr3, sessionId);
    const pendiente = await pedido(f, qr3, DISPO_B);
    const rechazado = await pedido(f, qr3, dispo(5));
    await f.as("mozo").mutation(api.rechazar, { accesoId: await idDe(f, sessionId, dispo(5)) });
    await f.as("mozo").mutation(api.cerrar, { sessionId });
    expect((await sesiones(f))[0]).toMatchObject({ estado: "cerrada", cerradaPor: f.users.mozo, cerradaEn: aprox(AHORA) });
    expect((await accesos(f)).map((a) => a.estado).sort()).toEqual(["rechazado", "vencido", "vencido"]);
    expect(await estadoDe(f, qr3, token)).toBe("vencido");
    expect(await estadoDe(f, qr3, pendiente)).toBe("vencido");
    expect(await estadoDe(f, qr3, rechazado)).toBe("rechazado");
    expect(await f.t.query(api.sesion, { qrId: qr3, token })).toBeNull();
    expect(await f.t.query(api.porQr, { qrId: qr3 })).toEqual({ numero: 3, abierta: false });
    expect(await f.t.mutation(api.solicitar, { qrId: qr3, dispositivo: DISPO_B })).toMatchObject({ ok: false, motivo: "sin_sesion" });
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
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 6 });
    const token = await unido(f, qr3, sessionId);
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
    const token = await unido(f, qr3, primera.sessionId);
    await f.as("mozo").mutation(api.cerrar, { sessionId: primera.sessionId });
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    expect(await f.t.query(api.sesion, { qrId: qr3, token })).toBeNull();
    expect(await estadoDe(f, qr3, token)).toBe("vencido");
  });

  it("estadoAcceso returns only the state, and staff queries never return tokens, hashes or devices", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const token = await pedido(f, qr3);
    expect(await f.t.query(api.estadoAcceso, { qrId: qr3, token })).toEqual({ estado: "pendiente" });
    const [s] = await accesos(f);
    const vistas = JSON.stringify([
      await f.as("mozo").query(api.mesas, {}),
      await f.as("mozo").query(api.dispositivos, { sessionId }),
      await f.as("mozo").query(api.solicitudes, { sessionId }),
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
