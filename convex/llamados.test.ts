// @vitest-environment edge-runtime
import { createECDH, randomBytes } from "node:crypto";
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { LLAMADOS_MSG } from "./_lib/llamados";
import { MSG, expectRejectedUnchanged, setup, type Fixture } from "./_test/access.fixture";

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);

type Motivo = "pedir_cuenta" | "quiero_pedir" | "necesito_algo" | "otro";
type Estado = "activo" | "en_camino" | "atendido" | "cancelado";
type Crear =
  | { ok: true; id: Id<"waiterCalls">; existente: boolean }
  | { ok: false; motivo: "muy_seguido"; mensaje: string; esperarMs: number };
type Propio = { _id: Id<"waiterCalls">; motivo: Motivo; texto: string | null; estado: Estado; creadoEn: number };
type Activo = {
  _id: Id<"waiterCalls">;
  mesaNumero: number;
  motivo: Motivo;
  texto: string | null;
  estado: Estado;
  creadoEn: number;
  enCaminoEn: number | null;
  enCaminoPor: string | null;
};
type MesaListada = { _id: Id<"tables">; sesion: { llamados: number; llamadosSinVoy: number } | null };

const api = {
  crearMesas: mut<{ ids: Id<"tables">[] }>("salon:crearMesas"),
  mesas: qry<MesaListada[]>("salon:mesas"),
  abrir: mut<{ sessionId: Id<"tableSessions"> }>("mesas:abrir"),
  cerrar: mut("mesas:cerrar"),
  solicitar: mut<{ ok: true; token: string }>("mesas:solicitar"),
  aceptar: mut("mesas:aceptar"),
  revocar: mut("mesas:revocar"),
  llamar: mut<Crear>("llamados:crear"),
  cancelar: mut("llamados:cancelar"),
  propios: qry<Propio[] | null>("llamados:propios"),
  activos: qry<Activo[]>("llamados:activos"),
  voy: mut("llamados:voy"),
  atendido: mut("llamados:atendido"),
};

const AHORA = Date.UTC(2026, 10, 25, 21, 0);
// convex-test stamps each transaction at max(clock, last commit + 1ms): timestamps drift a few ms.
const aprox = (n: number) => expect.closeTo(n, -2);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
});
afterEach(() => vi.useRealTimers());

const DISPO_A = "dispositivo-a-0001";
const DISPO_B = "dispositivo-b-0002";

async function unido(f: Fixture, qrId: string, sessionId: Id<"tableSessions">, dispositivo: string) {
  const r = await f.t.mutation(api.solicitar, { qrId, dispositivo });
  const acceso = await f.t.run(async (ctx) =>
    (await ctx.db.query("tableAccesses").collect()).find(
      (a) => a.sessionId === sessionId && a.dispositivo === dispositivo && a.estado === "pendiente",
    ),
  );
  await f.as("mozo").mutation(api.aceptar, { accesoId: acceso!._id });
  return { token: r.token, accesoId: acceso!._id };
}

type Salon = Awaited<ReturnType<typeof salon>>;
async function salon() {
  const f = await setup();
  const { ids } = await f.as("dueno").mutation(api.crearMesas, { numeros: [3, 5] });
  const qr = await f.t.run(async (ctx) => Promise.all(ids.map(async (id) => (await ctx.db.get(id))!.qrId)));
  const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: ids[0], comensales: 2 });
  const a = await unido(f, qr[0], sessionId, DISPO_A);
  return { f, mesa3: ids[0], mesa5: ids[1], qr3: qr[0], qr5: qr[1], sessionId, tokenA: a.token, accesoA: a.accesoId };
}

const filas = (f: Fixture) => f.t.run((ctx) => ctx.db.query("waiterCalls").collect());
const avisos = (f: Fixture) => f.t.run((ctx) => ctx.db.query("notificationDeliveries").collect());
const llamar = (s: Salon, motivo: Motivo = "pedir_cuenta", extra: Args = {}) =>
  s.f.t.mutation(api.llamar, { qrId: s.qr3, token: s.tokenA, motivo, ...extra });
const ok = (r: Crear) => {
  if (!r.ok) throw new Error(r.mensaje);
  return r;
};
const cancelarA = (s: Salon, id: Id<"waiterCalls">) =>
  s.f.t.mutation(api.cancelar, { qrId: s.qr3, token: s.tokenA, llamadoId: id });

describe("S1 S3 S9: creating a call", () => {
  it("stores an activo call from the screen with the table, session and access", async () => {
    const s = await salon();
    const r = ok(await llamar(s, "quiero_pedir"));
    expect(r.existente).toBe(false);
    const [c] = await filas(s.f);
    expect(c).toMatchObject({
      _id: r.id,
      sessionId: s.sessionId,
      tableId: s.mesa3,
      motivo: "quiero_pedir",
      origen: "pantalla",
      estado: "activo",
      accesoId: s.accesoA,
      creadoEn: aprox(AHORA),
    });
    expect(c.texto).toBeUndefined();
    expect(await s.f.t.query(api.propios, { qrId: s.qr3, token: s.tokenA })).toEqual([
      { _id: r.id, motivo: "quiero_pedir", texto: null, estado: "activo", creadoEn: aprox(AHORA) },
    ]);
  });

  it("accepts the four motivos; 'otro' keeps its trimmed texto", async () => {
    const s = await salon();
    for (const m of ["pedir_cuenta", "quiero_pedir", "necesito_algo"] as const) {
      ok(await llamar(s, m));
      vi.setSystemTime(Date.now() + 31_000);
    }
    const r = ok(await llamar(s, "otro", { texto: "  una silla de bebé " }));
    expect((await filas(s.f)).find((c) => c._id === r.id)?.texto).toBe("una silla de bebé");
    expect(await filas(s.f)).toHaveLength(4);
  });

  it("texto up to 80 characters is accepted, 81 is rejected and nothing is stored", async () => {
    const s = await salon();
    ok(await llamar(s, "otro", { texto: "x".repeat(80) }));
    vi.setSystemTime(Date.now() + 31_000);
    await expectRejectedUnchanged(s.f, () => llamar(s, "otro", { texto: "y".repeat(81) }), "INVALID_INPUT", LLAMADOS_MSG.texto);
    expect(await filas(s.f)).toHaveLength(1);
  });

  it("'otro' needs a texto, and the other motivos cannot carry one", async () => {
    const s = await salon();
    await expectRejectedUnchanged(s.f, () => llamar(s, "otro"), "INVALID_INPUT", LLAMADOS_MSG.texto);
    await expectRejectedUnchanged(s.f, () => llamar(s, "otro", { texto: "   " }), "INVALID_INPUT", LLAMADOS_MSG.texto);
    await expectRejectedUnchanged(s.f, () => llamar(s, "pedir_cuenta", { texto: "hola" }), "INVALID_INPUT", LLAMADOS_MSG.texto);
  });

  it("an unknown motivo is rejected and nothing is stored", async () => {
    const s = await salon();
    const antes = await s.f.snapshot();
    await expect(llamar(s, "pizza" as Motivo)).rejects.toBeDefined();
    expect(await s.f.snapshot()).toEqual(antes);
  });
});

describe("S5 R2: only a valid session access", () => {
  it("rejects a malformed, unknown, pending, revoked or foreign-table access without writing", async () => {
    const s = await salon();
    const pendiente = await s.f.t.mutation(api.solicitar, { qrId: s.qr3, dispositivo: DISPO_B });
    const crear = (c: Args) => s.f.t.mutation(api.llamar, { motivo: "pedir_cuenta", ...c });
    await expectRejectedUnchanged(s.f, () => crear({ qrId: s.qr3, token: "nope" }), "NOT_FOUND");
    await expectRejectedUnchanged(s.f, () => crear({ qrId: s.qr3, token: "0".repeat(64) }), "NOT_FOUND");
    await expectRejectedUnchanged(s.f, () => crear({ qrId: s.qr3, token: pendiente.token }), "NOT_FOUND");
    await expectRejectedUnchanged(s.f, () => crear({ qrId: s.qr5, token: s.tokenA }), "NOT_FOUND");
    await s.f.as("mozo").mutation(api.revocar, { accesoId: s.accesoA });
    await expectRejectedUnchanged(s.f, () => crear({ qrId: s.qr3, token: s.tokenA }), "NOT_FOUND");
    expect(await filas(s.f)).toEqual([]);
  });

  it("a closed session rejects the call", async () => {
    const s = await salon();
    await s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId });
    await expectRejectedUnchanged(s.f, () => llamar(s), "NOT_FOUND");
  });

  it("propios reads null and cancelar rejects with an invalid access", async () => {
    const s = await salon();
    const { id } = ok(await llamar(s));
    expect(await s.f.t.query(api.propios, { qrId: s.qr3, token: "0".repeat(64) })).toBeNull();
    expect(await s.f.t.query(api.propios, { qrId: s.qr5, token: s.tokenA })).toBeNull();
    await expectRejectedUnchanged(
      s.f,
      () => s.f.t.mutation(api.cancelar, { qrId: s.qr3, token: "0".repeat(64), llamadoId: id }),
      "NOT_FOUND",
    );
  });
});

describe("S4 R1: one active call per table and motivo", () => {
  it("two 'pedir la cuenta' in a row give one call; the second returns the existing one", async () => {
    const s = await salon();
    const a = ok(await llamar(s));
    vi.setSystemTime(AHORA + 1000);
    const b = ok(await llamar(s));
    expect(b).toEqual({ ok: true, id: a.id, existente: true });
    expect(await filas(s.f)).toHaveLength(1);
  });

  it("another device of the same table also gets the existing call", async () => {
    const s = await salon();
    const a = ok(await llamar(s));
    const b = await unido(s.f, s.qr3, s.sessionId, DISPO_B);
    const r = ok(await s.f.t.mutation(api.llamar, { qrId: s.qr3, token: b.token, motivo: "pedir_cuenta" }));
    expect(r).toEqual({ ok: true, id: a.id, existente: true });
    expect(await filas(s.f)).toHaveLength(1);
  });

  it("an en_camino call is still active; after atendido or cancelado a new one can be made", async () => {
    const s = await salon();
    const a = ok(await llamar(s));
    await s.f.as("mozo").mutation(api.voy, { llamadoId: a.id });
    vi.setSystemTime(AHORA + 40_000);
    expect(ok(await llamar(s))).toEqual({ ok: true, id: a.id, existente: true });
    await s.f.as("mozo").mutation(api.atendido, { llamadoId: a.id });
    const b = ok(await llamar(s));
    expect(b.existente).toBe(false);
    expect(b.id).not.toBe(a.id);
    vi.setSystemTime(AHORA + 83_000);
    await cancelarA(s, b.id);
    vi.setSystemTime(AHORA + 124_000);
    expect(ok(await llamar(s)).existente).toBe(false);
  });

  it("different motivos coexist", async () => {
    const s = await salon();
    ok(await llamar(s, "pedir_cuenta"));
    vi.setSystemTime(AHORA + 31_000);
    ok(await llamar(s, "necesito_algo"));
    expect(await filas(s.f)).toHaveLength(2);
  });
});

describe("S5 rate limit: 1 call every 30 s per access", () => {
  it("rejects a different-motivo call at 29 s (nothing stored) and accepts it at 30 s", async () => {
    const s = await salon();
    ok(await llamar(s, "pedir_cuenta"));
    // The mesa-open/accept transactions and the first call each advance convex-test's clock by ~1 ms.
    const creada = (await filas(s.f))[0].creadoEn;
    vi.setSystemTime(creada + 29_000);
    const antes = await s.f.snapshot();
    const r = await llamar(s, "necesito_algo");
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.motivo).toBe("muy_seguido");
      expect(typeof r.mensaje).toBe("string");
      expect(r.esperarMs).toBeGreaterThan(0);
      expect(r.esperarMs).toBeLessThanOrEqual(1000);
    }
    expect(await s.f.snapshot()).toEqual(antes);
    vi.setSystemTime(creada + 30_000);
    expect(ok(await llamar(s, "necesito_algo")).existente).toBe(false);
    expect(await filas(s.f)).toHaveLength(2);
  });

  it("a duplicate returning the existing call does not count as a new call", async () => {
    const s = await salon();
    ok(await llamar(s, "pedir_cuenta"));
    const creada = (await filas(s.f))[0].creadoEn;
    vi.setSystemTime(creada + 20_000);
    expect(ok(await llamar(s, "pedir_cuenta")).existente).toBe(true);
    // 30 s after the real creation (not after the duplicate), a new motivo goes through.
    vi.setSystemTime(creada + 30_000);
    expect(ok(await llamar(s, "quiero_pedir")).existente).toBe(false);
  });

  it("the limit is per access: another device is not limited by the first", async () => {
    const s = await salon();
    ok(await llamar(s, "pedir_cuenta"));
    const b = await unido(s.f, s.qr3, s.sessionId, DISPO_B);
    vi.setSystemTime(AHORA + 1000);
    const r = ok(await s.f.t.mutation(api.llamar, { qrId: s.qr3, token: b.token, motivo: "necesito_algo" }));
    expect(r.existente).toBe(false);
  });

  it("a cancelled call still counts toward the limit", async () => {
    const s = await salon();
    const a = ok(await llamar(s, "pedir_cuenta"));
    await cancelarA(s, a.id);
    vi.setSystemTime(AHORA + 5_000);
    expect((await llamar(s, "pedir_cuenta")).ok).toBe(false);
  });
});

describe("S3 RF1 RF2: the diner cancels and sees the estado", () => {
  it("cancels an activo call of the own table and stamps canceladoEn", async () => {
    const s = await salon();
    const a = ok(await llamar(s));
    vi.setSystemTime(AHORA + 5000);
    expect(await cancelarA(s, a.id)).toBeNull();
    const [c] = await filas(s.f);
    expect(c).toMatchObject({ estado: "cancelado", canceladoEn: aprox(AHORA + 5000) });
    expect(await s.f.as("mozo").query(api.activos, {})).toEqual([]);
  });

  it("cannot cancel once en_camino or atendido, or twice; the call stays unchanged", async () => {
    const s = await salon();
    const a = ok(await llamar(s));
    await s.f.as("mozo").mutation(api.voy, { llamadoId: a.id });
    await expectRejectedUnchanged(s.f, () => cancelarA(s, a.id), "INVALID_TRANSITION", LLAMADOS_MSG.noActivo);
    await s.f.as("mozo").mutation(api.atendido, { llamadoId: a.id });
    await expectRejectedUnchanged(s.f, () => cancelarA(s, a.id), "INVALID_TRANSITION", LLAMADOS_MSG.noActivo);
  });

  it("cannot cancel a call of another table's session", async () => {
    const s = await salon();
    const { sessionId } = await s.f.as("mozo").mutation(api.abrir, { mesaId: s.mesa5, comensales: 2 });
    const otro = await unido(s.f, s.qr5, sessionId, DISPO_B);
    const a = ok(await llamar(s));
    await expectRejectedUnchanged(
      s.f,
      () => s.f.t.mutation(api.cancelar, { qrId: s.qr5, token: otro.token, llamadoId: a.id }),
      "NOT_FOUND",
    );
  });

  it("propios lists only the session's calls with their current estado", async () => {
    const s = await salon();
    const { sessionId } = await s.f.as("mozo").mutation(api.abrir, { mesaId: s.mesa5, comensales: 2 });
    const otro = await unido(s.f, s.qr5, sessionId, DISPO_B);
    const a = ok(await llamar(s));
    await s.f.t.mutation(api.llamar, { qrId: s.qr5, token: otro.token, motivo: "otro", texto: "agua" });
    await s.f.as("mozo").mutation(api.voy, { llamadoId: a.id });
    const lista = await s.f.t.query(api.propios, { qrId: s.qr3, token: s.tokenA });
    expect(lista).toEqual([
      { _id: a.id, motivo: "pedir_cuenta", texto: null, estado: "en_camino", creadoEn: aprox(AHORA) },
    ]);
  });
});

describe("S8 S3 S7: staff with calls.attend", () => {
  it("lists active calls with table number, motivo, texto, estado and timestamps, oldest first", async () => {
    const s = await salon();
    const a = ok(await llamar(s, "otro", { texto: "cuchara" }));
    vi.setSystemTime(AHORA + 31_000);
    const b = ok(await llamar(s, "pedir_cuenta"));
    const lista = await s.f.as("mozo").query(api.activos, {});
    expect(lista).toEqual([
      {
        _id: a.id,
        mesaId: s.mesa3,
        mesaNumero: 3,
        motivo: "otro",
        texto: "cuchara",
        estado: "activo",
        creadoEn: aprox(AHORA),
        enCaminoEn: null,
        enCaminoPor: null,
      },
      expect.objectContaining({ _id: b.id, mesaNumero: 3, motivo: "pedir_cuenta", texto: null }),
    ]);
  });

  it("Voy moves activo to en_camino and records who, when and the time to Voy (R4)", async () => {
    const s = await salon();
    const a = ok(await llamar(s));
    vi.setSystemTime(AHORA + 12_000);
    expect(await s.f.as("mozo").mutation(api.voy, { llamadoId: a.id })).toBeNull();
    const [c] = await filas(s.f);
    expect(c).toMatchObject({ estado: "en_camino", enCaminoPor: s.f.users.mozo, enCaminoEn: aprox(AHORA + 12_000) });
    expect(c.msHastaVoy).toBeCloseTo(12_000, -2);
    const [fila] = await s.f.as("encargado").query(api.activos, {});
    expect(fila).toMatchObject({ estado: "en_camino", enCaminoPor: "mozo", enCaminoEn: aprox(AHORA + 12_000) });
  });

  it("the first Voy wins: a second Voy (other or same member) is rejected and changes nothing", async () => {
    const s = await salon();
    const a = ok(await llamar(s));
    await s.f.as("mozo").mutation(api.voy, { llamadoId: a.id });
    await expectRejectedUnchanged(s.f, () => s.f.as("encargado").mutation(api.voy, { llamadoId: a.id }), "INVALID_TRANSITION", LLAMADOS_MSG.noActivo);
    await expectRejectedUnchanged(s.f, () => s.f.as("mozo").mutation(api.voy, { llamadoId: a.id }), "INVALID_TRANSITION", LLAMADOS_MSG.noActivo);
    expect((await filas(s.f))[0].enCaminoPor).toBe(s.f.users.mozo);
  });

  it("Atendido moves en_camino to atendido and records who, when and the time to Atendido (R4)", async () => {
    const s = await salon();
    const a = ok(await llamar(s));
    vi.setSystemTime(AHORA + 10_000);
    await s.f.as("mozo").mutation(api.voy, { llamadoId: a.id });
    vi.setSystemTime(AHORA + 70_000);
    expect(await s.f.as("encargado").mutation(api.atendido, { llamadoId: a.id })).toBeNull();
    const [c] = await filas(s.f);
    expect(c).toMatchObject({ estado: "atendido", atendidoPor: s.f.users.encargado, atendidoEn: aprox(AHORA + 70_000) });
    expect(c.msHastaVoy).toBeCloseTo(10_000, -2);
    expect(c.msHastaAtendido).toBeCloseTo(70_000, -2);
    expect(await s.f.as("mozo").query(api.activos, {})).toEqual([]);
  });

  it("Atendido straight from activo is rejected (S3) and changes nothing", async () => {
    const s = await salon();
    const a = ok(await llamar(s));
    await expectRejectedUnchanged(s.f, () => s.f.as("mozo").mutation(api.atendido, { llamadoId: a.id }), "INVALID_TRANSITION", LLAMADOS_MSG.noEnCamino);
  });

  it("Voy/Atendido on atendido or cancelado calls are rejected and change nothing", async () => {
    const s = await salon();
    const a = ok(await llamar(s));
    await s.f.as("mozo").mutation(api.voy, { llamadoId: a.id });
    await s.f.as("mozo").mutation(api.atendido, { llamadoId: a.id });
    await expectRejectedUnchanged(s.f, () => s.f.as("mozo").mutation(api.voy, { llamadoId: a.id }), "INVALID_TRANSITION", LLAMADOS_MSG.noActivo);
    await expectRejectedUnchanged(s.f, () => s.f.as("mozo").mutation(api.atendido, { llamadoId: a.id }), "INVALID_TRANSITION", LLAMADOS_MSG.noEnCamino);
    vi.setSystemTime(AHORA + 62_000);
    const b = ok(await llamar(s));
    await cancelarA(s, b.id);
    await expectRejectedUnchanged(s.f, () => s.f.as("mozo").mutation(api.voy, { llamadoId: b.id }), "INVALID_TRANSITION", LLAMADOS_MSG.noActivo);
    await expectRejectedUnchanged(s.f, () => s.f.as("mozo").mutation(api.atendido, { llamadoId: b.id }), "INVALID_TRANSITION", LLAMADOS_MSG.noEnCamino);
  });

  it("a member without calls.attend and an anonymous caller are rejected without writing", async () => {
    const s = await salon();
    const a = ok(await llamar(s));
    await expectRejectedUnchanged(s.f, () => s.f.as("cocina").query(api.activos, {}), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(s.f, () => s.f.as("cocina").mutation(api.voy, { llamadoId: a.id }), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(s.f, () => s.f.as("cocina").mutation(api.atendido, { llamadoId: a.id }), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(s.f, () => s.f.t.query(api.activos, {}), "UNAUTHENTICATED");
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.voy, { llamadoId: a.id }), "UNAUTHENTICATED");
  });
});

describe("S6 R3: closing the table cancels its active calls", () => {
  it("activo and en_camino calls become cancelado; atendido stay; other tables are untouched", async () => {
    const s = await salon();
    const { sessionId } = await s.f.as("mozo").mutation(api.abrir, { mesaId: s.mesa5, comensales: 2 });
    const otro = await unido(s.f, s.qr5, sessionId, DISPO_B);
    const enOtra = ok(await s.f.t.mutation(api.llamar, { qrId: s.qr5, token: otro.token, motivo: "pedir_cuenta" }));
    const a = ok(await llamar(s, "pedir_cuenta"));
    vi.setSystemTime(AHORA + 31_000);
    const b = ok(await llamar(s, "quiero_pedir"));
    vi.setSystemTime(AHORA + 62_000);
    const c = ok(await llamar(s, "necesito_algo"));
    await s.f.as("mozo").mutation(api.voy, { llamadoId: b.id });
    await s.f.as("mozo").mutation(api.voy, { llamadoId: c.id });
    await s.f.as("mozo").mutation(api.atendido, { llamadoId: c.id });
    vi.setSystemTime(AHORA + 93_000);
    await s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId });
    const por = new Map((await filas(s.f)).map((x) => [x._id, x]));
    expect(por.get(a.id)).toMatchObject({ estado: "cancelado", canceladoEn: aprox(AHORA + 93_000) });
    expect(por.get(b.id)).toMatchObject({ estado: "cancelado", canceladoEn: aprox(AHORA + 93_000) });
    expect(por.get(c.id)?.estado).toBe("atendido");
    expect(por.get(c.id)?.canceladoEn).toBeUndefined();
    expect(por.get(enOtra.id)?.estado).toBe("activo");
    expect((await s.f.as("mozo").query(api.activos, {})).map((x) => x._id)).toEqual([enOtra.id]);
  });
});

describe("S8: aviso to every member with calls.attend", () => {
  async function conPush() {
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

  it("enqueues one aviso per member with calls.attend (not cocina, not deactivated), without the texto", async () => {
    const s = await conPush();
    const a = ok(await llamar(s, "otro", { texto: "algo privado" }));
    const del = (await avisos(s.f)).filter((x) => x.clave === `llamado.nuevo:${a.id}`);
    expect(del.map((x) => x.userId).sort()).toEqual(
      [s.f.users.dueno, s.f.users.encargado, s.f.users.gestor, s.f.users.mozo].sort(),
    );
    for (const x of del) {
      expect(x).toMatchObject({ titulo: "Llamado de mesa", cuerpo: "Mesa 3 · Otro", url: "/mozo/llamados" });
    }
    expect((await avisos(s.f)).filter((x) => x.clave !== `llamado.nuevo:${a.id}`)).toEqual([]);
  });

  it("a duplicate or rate-limited call enqueues nothing extra", async () => {
    const s = await conPush();
    ok(await llamar(s));
    const n = (await avisos(s.f)).length;
    expect(n).toBeGreaterThan(0);
    vi.setSystemTime(AHORA + 1000);
    await llamar(s, "pedir_cuenta");
    await llamar(s, "necesito_algo");
    expect((await avisos(s.f)).length).toBe(n);
  });

  it("salon.mesas shows the active-call count per session (activo + en_camino) and those without Voy", async () => {
    const s = await salon();
    const cero = (await s.f.as("mozo").query(api.mesas, {})).find((m) => m._id === s.mesa3);
    expect(cero?.sesion).toMatchObject({ llamados: 0, llamadosSinVoy: 0 });
    const a = ok(await llamar(s, "pedir_cuenta"));
    vi.setSystemTime(AHORA + 31_000);
    ok(await llamar(s, "necesito_algo"));
    await s.f.as("mozo").mutation(api.voy, { llamadoId: a.id });
    const mesas = await s.f.as("mozo").query(api.mesas, {});
    expect(mesas.find((m) => m._id === s.mesa3)?.sesion).toMatchObject({ llamados: 2, llamadosSinVoy: 1 });
    expect(mesas.find((m) => m._id === s.mesa5)?.sesion).toBeNull();
  });
});
