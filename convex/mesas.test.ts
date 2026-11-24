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

type Union = { ok: true; token: string } | { ok: false; motivo: "codigo" | "bloqueada" | "sin_sesion"; mensaje: string };
type MesaListada = {
  _id: Id<"tables">;
  numero: number;
  estado: "libre" | "ocupada";
  sesion: { _id: Id<"tableSessions">; comensales: number; abiertaEn: number; dispositivos: number; bloqueadaHasta: number | null } | null;
};

const api = {
  crearMesas: mut<{ ids: Id<"tables">[] }>("salon:crearMesas"),
  mesas: qry<MesaListada[]>("salon:mesas"),
  setMesaActiva: mut("salon:setMesaActiva"),
  abrir: mut<{ sessionId: Id<"tableSessions">; codigo: string }>("mesas:abrir"),
  regenerarCodigo: mut<{ codigo: string }>("mesas:regenerarCodigo"),
  cerrar: mut("mesas:cerrar"),
  dispositivos: qry<{ _id: Id<"tableAccesses">; estado: string; creadoEn: number }[]>("mesas:dispositivos"),
  revocar: mut("mesas:revocar"),
  porQr: qry<{ numero: number; abierta: boolean } | null>("mesas:porQr"),
  unirse: mut<Union>("mesas:unirse"),
  sesion: qry<{ numero: number; sector: string | null; comensales: number; abiertaEn: number } | null>("mesas:sesion"),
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

/** A bar with tables 3 and 5; returns their QR ids. */
async function salon() {
  const f = await setup();
  const { ids } = await f.as("dueno").mutation(api.crearMesas, { numeros: [3, 5] });
  const qr = await f.t.run(async (ctx) => Promise.all(ids.map(async (id) => (await ctx.db.get(id))!.qrId)));
  return { f, mesa3: ids[0], mesa5: ids[1], qr3: qr[0], qr5: qr[1] };
}

const sesiones = (f: Fixture) => f.t.run((ctx) => ctx.db.query("tableSessions").collect());
const accesos = (f: Fixture) => f.t.run((ctx) => ctx.db.query("tableAccesses").collect());
const auditDe = (f: Fixture, accion: string) =>
  f.t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).filter((r) => r.accion === accion));
const otroCodigo = (codigo: string) => String((Number(codigo) + 1) % 1_000_000).padStart(6, "0");

async function unido(f: Fixture, qrId: string, codigo: string, dispositivo = DISPO_A) {
  const r = await f.t.mutation(api.unirse, { qrId, codigo, dispositivo });
  if (!r.ok) throw new Error(`join failed: ${r.mensaje}`);
  return r.token;
}

describe("S8 R2 + R9: opening a table", () => {
  it("creates an open session with a random 6-digit code stored hashed, and marks the table ocupada", async () => {
    const { f, mesa3 } = await salon();
    const { sessionId, codigo } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 4 });
    expect(codigo).toMatch(/^\d{6}$/);
    const [s] = await sesiones(f);
    expect(s).toMatchObject({ _id: sessionId, tableId: mesa3, estado: "abierta", comensales: 4, abiertaPor: f.users.mozo, abiertaEn: aprox(AHORA) });
    expect(JSON.stringify(s)).not.toContain(codigo);
    expect(s.codigoHash).toMatch(/^[0-9a-f]{64}$/);
    const mesas = await f.as("mozo").query(api.mesas, {});
    expect(mesas.find((m) => m._id === mesa3)).toMatchObject({
      estado: "ocupada",
      sesion: { _id: sessionId, comensales: 4, abiertaEn: aprox(AHORA), dispositivos: 0, bloqueadaHasta: null },
    });
    expect(mesas.find((m) => m._id !== mesa3)).toMatchObject({ estado: "libre", sesion: null });
    const [row] = await auditDe(f, "tables.open");
    expect(JSON.stringify(row)).not.toContain(codigo);
    expect(JSON.stringify(row)).not.toContain(s.codigoHash);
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
  it("without an open session it says so (the page sends the diner to the carta); with one it asks for the code", async () => {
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

describe("S9 R3 + S11 R5: joining", () => {
  it("two devices join the same table, each with its own token stored hashed", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { codigo } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const a = await unido(f, qr3, codigo, DISPO_A);
    const b = await unido(f, qr3, codigo, DISPO_B);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(b).not.toBe(a);
    const filas = await accesos(f);
    expect(filas).toHaveLength(2);
    for (const fila of filas) {
      expect(fila.estado).toBe("activo");
      expect(JSON.stringify(fila)).not.toContain(a);
      expect(JSON.stringify(fila)).not.toContain(b);
    }
    for (const token of [a, b]) {
      expect(await f.t.query(api.sesion, { qrId: qr3, token })).toEqual({ numero: 3, sector: null, comensales: 2, abiertaEn: aprox(AHORA) });
    }
    expect((await f.as("mozo").query(api.mesas, {})).find((m) => m.numero === 3)?.sesion?.dispositivos).toBe(2);
  });

  it("the same device joining again replaces its previous access", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { codigo, sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const viejo = await unido(f, qr3, codigo);
    const nuevo = await unido(f, qr3, codigo);
    expect(await f.t.query(api.sesion, { qrId: qr3, token: viejo })).toBeNull();
    expect(await f.t.query(api.sesion, { qrId: qr3, token: nuevo })).not.toBeNull();
    expect((await f.as("mozo").query(api.dispositivos, { sessionId })).map((d) => d.estado).sort()).toEqual(["activo", "revocado"]);
  });

  it("QR of table 3 with the code of table 5 is rejected", async () => {
    const { f, mesa3, mesa5, qr3 } = await salon();
    const tres = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const cinco = await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 2 });
    const codigo = cinco.codigo === tres.codigo ? otroCodigo(tres.codigo) : cinco.codigo;
    expect(await f.t.mutation(api.unirse, { qrId: qr3, codigo, dispositivo: DISPO_A })).toEqual({
      ok: false,
      motivo: "codigo",
      mensaje: "Código incorrecto, te quedan 4 intentos",
    });
    expect(await accesos(f)).toEqual([]);
  });

  it("a QR without an open session does not join", async () => {
    const { f, qr3 } = await salon();
    expect(await f.t.mutation(api.unirse, { qrId: qr3, codigo: "123456", dispositivo: DISPO_A })).toEqual({
      ok: false,
      motivo: "sin_sesion",
      mensaje: "La mesa no está abierta.",
    });
    expect(await accesos(f)).toEqual([]);
  });

  it("S15: a code that is not 6 digits, a bad device id or an unknown QR is rejected without counting an attempt", async () => {
    const { f, mesa3, qr3 } = await salon();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    for (const codigo of ["12345", "1234567", "12a456", " 123456"]) {
      await expectRejectedUnchanged(f, () => f.t.mutation(api.unirse, { qrId: qr3, codigo, dispositivo: DISPO_A }), "INVALID_INPUT", "El código tiene 6 números.");
    }
    await expectRejectedUnchanged(f, () => f.t.mutation(api.unirse, { qrId: qr3, codigo: "123456", dispositivo: "x" }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => f.t.mutation(api.unirse, { qrId: "f".repeat(32), codigo: "123456", dispositivo: DISPO_A }), "NOT_FOUND");
    expect((await sesiones(f))[0].fallidos).toBe(0);
  });
});

describe("S10 R4: wrong codes lock the table", () => {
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

  it("counts down, locks for 10 minutes after the fifth wrong code, warns only the waiter who opened it, then unlocks", async () => {
    const { f, mesa3, qr3 } = await conAvisos();
    const { codigo } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const malo = otroCodigo(codigo);
    const intento = (c = malo, dispositivo = DISPO_A) => f.t.mutation(api.unirse, { qrId: qr3, codigo: c, dispositivo });
    for (const quedan of [4, 3, 2]) {
      expect(await intento()).toEqual({ ok: false, motivo: "codigo", mensaje: `Código incorrecto, te quedan ${quedan} intentos` });
    }
    expect(await intento()).toEqual({ ok: false, motivo: "codigo", mensaje: "Código incorrecto, te queda 1 intento" });
    const bloqueo = { ok: false, motivo: "bloqueada", mensaje: "Pedile el código al mozo" };
    expect(await intento()).toEqual(bloqueo);
    // Locked: even the right code from another device does not join.
    expect(await intento(codigo, DISPO_B)).toEqual(bloqueo);
    expect(await accesos(f)).toEqual([]);
    const avisos = await f.t.run((ctx) => ctx.db.query("notificationDeliveries").collect());
    expect(avisos.map((a) => a.userId)).toEqual([f.users.mozo]);
    expect(avisos[0].clave).toMatch(/^mesa\.bloqueada:/);
    const hasta = (await f.as("mozo").query(api.mesas, {})).find((m) => m.numero === 3)?.sesion?.bloqueadaHasta as number;
    expect(hasta).toEqual(aprox(AHORA + 10 * 60_000));

    vi.setSystemTime(hasta - 1);
    expect(await intento(codigo, DISPO_B)).toEqual(bloqueo);
    vi.setSystemTime(hasta);
    expect(await intento(codigo, DISPO_B)).toMatchObject({ ok: true });
    // After the lock the counter starts again.
    expect(await intento(malo, DISPO_B)).toEqual({ ok: false, motivo: "codigo", mensaje: "Código incorrecto, te quedan 4 intentos" });
  });

  it("uses the singular for the last attempt left", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { codigo } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    for (let i = 0; i < 3; i++) await f.t.mutation(api.unirse, { qrId: qr3, codigo: otroCodigo(codigo), dispositivo: DISPO_A });
    expect(await f.t.mutation(api.unirse, { qrId: qr3, codigo: otroCodigo(codigo), dispositivo: DISPO_A })).toEqual({
      ok: false,
      motivo: "codigo",
      mensaje: "Código incorrecto, te queda 1 intento",
    });
  });

  it("S15: a device that fails 10 times across tables is locked for 10 minutes", async () => {
    const { f, mesa3, mesa5, qr3, qr5 } = await salon();
    const tres = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const cinco = await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 2 });
    for (let i = 0; i < 4; i++) await f.t.mutation(api.unirse, { qrId: qr3, codigo: otroCodigo(tres.codigo), dispositivo: DISPO_A });
    for (let i = 0; i < 4; i++) await f.t.mutation(api.unirse, { qrId: qr5, codigo: otroCodigo(cinco.codigo), dispositivo: DISPO_A });
    // Regenerating resets the session counters, not the device's.
    const nuevo3 = await f.as("mozo").mutation(api.regenerarCodigo, { sessionId: tres.sessionId });
    await f.t.mutation(api.unirse, { qrId: qr3, codigo: otroCodigo(nuevo3.codigo), dispositivo: DISPO_A });
    await f.t.mutation(api.unirse, { qrId: qr3, codigo: otroCodigo(nuevo3.codigo), dispositivo: DISPO_A });
    const bloqueo = { ok: false, motivo: "bloqueada", mensaje: "Pedile el código al mozo" };
    expect(await f.t.mutation(api.unirse, { qrId: qr3, codigo: nuevo3.codigo, dispositivo: DISPO_A })).toEqual(bloqueo);
    expect(await f.t.mutation(api.unirse, { qrId: qr3, codigo: nuevo3.codigo, dispositivo: DISPO_B })).toMatchObject({ ok: true });
    const dispo = await f.t.run((ctx) => ctx.db.query("tableJoinDevices").collect());
    vi.setSystemTime(dispo.find((d) => d.dispositivo === DISPO_A)!.bloqueadoHasta!);
    expect(await f.t.mutation(api.unirse, { qrId: qr3, codigo: nuevo3.codigo, dispositivo: DISPO_A })).toMatchObject({ ok: true });
  });
});

describe("S12 R6: regenerating the code", () => {
  it("the old code fails, the new one works, accesses already issued keep working, and the lock is lifted", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { sessionId, codigo: viejo } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const token = await unido(f, qr3, viejo);
    for (let i = 0; i < 5; i++) await f.t.mutation(api.unirse, { qrId: qr3, codigo: otroCodigo(viejo), dispositivo: DISPO_B });
    const { codigo: nuevo } = await f.as("encargado").mutation(api.regenerarCodigo, { sessionId });
    expect(nuevo).toMatch(/^\d{6}$/);
    if (nuevo !== viejo) {
      expect(await f.t.mutation(api.unirse, { qrId: qr3, codigo: viejo, dispositivo: "dispositivo-c-0003" })).toMatchObject({ ok: false, motivo: "codigo" });
    }
    expect(await f.t.mutation(api.unirse, { qrId: qr3, codigo: nuevo, dispositivo: "dispositivo-d-0004" })).toMatchObject({ ok: true });
    expect(await f.t.query(api.sesion, { qrId: qr3, token })).not.toBeNull();
    expect(await auditDe(f, "tables.regenerateCode")).toHaveLength(1);
  });

  it("needs tables.open and an open session", async () => {
    const { f, mesa3 } = await salon();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(api.regenerarCodigo, { sessionId }), "FORBIDDEN", MSG.noPermission);
    await f.as("mozo").mutation(api.cerrar, { sessionId });
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.regenerarCodigo, { sessionId }), "INVALID_TRANSITION", "La mesa ya está cerrada.");
  });
});

describe("S6 RF3 + S12: devices and revocation", () => {
  it("the waiter sees joined devices and revokes one; the revoked token no longer reads the session", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { sessionId, codigo } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const a = await unido(f, qr3, codigo, DISPO_A);
    const b = await unido(f, qr3, codigo, DISPO_B);
    const lista = await f.as("mozo").query(api.dispositivos, { sessionId });
    expect(lista.map((d) => [d.estado, d.creadoEn])).toEqual([
      ["activo", aprox(AHORA)],
      ["activo", aprox(AHORA)],
    ]);
    expect(JSON.stringify(lista)).not.toMatch(/tokenHash|dispositivo-/);
    const fila = (await accesos(f)).find((x) => x.dispositivo === DISPO_A)!;
    await f.as("mozo").mutation(api.revocar, { accesoId: fila._id });
    expect(await f.t.query(api.sesion, { qrId: qr3, token: a })).toBeNull();
    expect(await f.t.query(api.sesion, { qrId: qr3, token: b })).not.toBeNull();
    expect(await auditDe(f, "tables.revokeAccess")).toHaveLength(1);
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.revocar, { accesoId: fila._id }), "INVALID_TRANSITION", "Ese acceso ya no está activo.");
    await expectRejectedUnchanged(f, () => f.as("cocina").query(api.dispositivos, { sessionId }), "FORBIDDEN", MSG.noPermission);
  });
});

describe("S12 R7 + S14 R10: closing", () => {
  it("closing frees the table, expires every access and rejects them afterwards", async () => {
    const { f, mesa3, qr3 } = await salon();
    const { sessionId, codigo } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const token = await unido(f, qr3, codigo);
    await f.as("mozo").mutation(api.cerrar, { sessionId });
    expect((await sesiones(f))[0]).toMatchObject({ estado: "cerrada", cerradaPor: f.users.mozo, cerradaEn: aprox(AHORA) });
    expect((await accesos(f)).map((a) => a.estado)).toEqual(["vencido"]);
    expect(await f.t.query(api.sesion, { qrId: qr3, token })).toBeNull();
    expect(await f.t.query(api.porQr, { qrId: qr3 })).toEqual({ numero: 3, abierta: false });
    expect(await f.t.mutation(api.unirse, { qrId: qr3, codigo, dispositivo: DISPO_B })).toMatchObject({ ok: false, motivo: "sin_sesion" });
    expect((await f.as("mozo").query(api.mesas, {})).find((m) => m.numero === 3)).toMatchObject({ estado: "libre", sesion: null });
    expect(await auditDe(f, "tables.close")).toHaveLength(1);
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.cerrar, { sessionId }), "INVALID_TRANSITION", "La mesa ya está cerrada.");
    // The table can be opened again with a new session.
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 3 });
    expect(await sesiones(f)).toHaveLength(2);
  });

  it("a table with an unpaid order needs a motivo to close; a paid or cancelled one does not", async () => {
    const { f, mesa3 } = await salon();
    const c = await cartaDePrueba(f);
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const nuevoPedido = async () =>
      (await f.as("mozo").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.flan, opciones: [], cantidad: 1 }] })).id;
    const orderId = await nuevoPedido();
    await f.t.run((ctx) => ctx.db.patch(orderId, { sessionId }));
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
        monto: 100,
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
  it("the access of table 3 used to read table 5 is not found", async () => {
    const { f, mesa3, mesa5, qr3, qr5 } = await salon();
    const { codigo } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 6 });
    const token = await unido(f, qr3, codigo);
    expect(await f.t.query(api.sesion, { qrId: qr5, token })).toBeNull();
    expect(await f.t.query(api.sesion, { qrId: qr3, token: "0".repeat(64) })).toBeNull();
    expect(await f.t.query(api.sesion, { qrId: qr3, token: "" })).toBeNull();
  });

  it("an access of a closed session is rejected even if the table is open again", async () => {
    const { f, mesa3, qr3 } = await salon();
    const primera = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const token = await unido(f, qr3, primera.codigo);
    await f.as("mozo").mutation(api.cerrar, { sessionId: primera.sessionId });
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    expect(await f.t.query(api.sesion, { qrId: qr3, token })).toBeNull();
  });

  it("staff queries never return the code or its hash", async () => {
    const { f, mesa3 } = await salon();
    const { sessionId, codigo } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const [s] = await sesiones(f);
    const vistas = JSON.stringify([await f.as("mozo").query(api.mesas, {}), await f.as("mozo").query(api.dispositivos, { sessionId })]);
    expect(vistas).not.toContain(s.codigoHash);
    expect(vistas).not.toContain(codigo);
    await expectError(f.as("cocina").query(api.mesas, {}), "FORBIDDEN", MSG.noPermission);
  });
});
