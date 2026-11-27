// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import type { Id } from "./_generated/dataModel";
import { expectRejectedUnchanged, MSG as ACCESS_MSG, setup } from "./_test/access.fixture";
import { cartaDePrueba } from "./_test/orders.helper";

/**
 * pago-por-items T6 (S12, L12): equal parts and names never exceed the table's comensales, and the
 * waiter can change comensales on an open table. Through the public Convex functions only.
 */

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);
type Division = { partes: number; pagadas: number; enCurso: number; faltan: number };
type Estado = { comensales?: number; division: Division | null };

const api = {
  crearMesas: mut<{ ids: Id<"tables">[] }>("salon:crearMesas"),
  abrir: mut<{ sessionId: Id<"tableSessions"> }>("mesas:abrir"),
  cerrar: mut("mesas:cerrar"),
  cambiarComensales: mut<{ comensales: number }>("mesas:cambiarComensales"),
  solicitar: mut<{ ok: true; token: string }>("mesas:solicitar"),
  aceptar: mut("mesas:aceptar"),
  sesion: qry<{ comensales: number } | null>("mesas:sesion"),
  enviar: mut<{ id: Id<"orders"> }>("comandas:enviar"),
  crear: mut<{ id: Id<"sessionPersons"> }>("personas:crear"),
  crearComensal: mut<{ id: Id<"sessionPersons"> }>("personas:crearComensal"),
  dividir: mut<Division>("pagosMesa:dividir"),
  dividirMesa: mut<Division>("pagosMesa:dividirMesa"),
  estado: qry<Estado | null>("pagosMesa:estado"),
  estadoDeMesa: qry<Estado | null>("pagosMesa:estadoDeMesa"),
};

const MSG = {
  limite: (n: number) => `La mesa tiene ${n} comensales: se puede dividir en ${n} como máximo.`,
  sinDividir: "La mesa tiene 1 comensal: no se puede dividir.",
  partes: "Los participantes tienen que ser entre 2 y 30.",
  comensales: "La cantidad de comensales tiene que ser un entero entre 1 y 50.",
  nombres: (n: number) => `Ya hay tantos nombres como comensales (${n}): pedí que se suba la cantidad de comensales de la mesa.`,
  bajarPartes: (p: number) => `La mesa ya está dividida en ${p} partes: no se puede bajar de ${p} comensales.`,
  bajarNombres: (n: number) => `La mesa tiene ${n === 1 ? "1 nombre cargado" : `${n} nombres cargados`}: no se puede bajar de ${n} comensales.`,
  sinSesion: "La mesa no está abierta.",
};

/** Table 3 open with `comensales`, a diner with access; table 5 closed. */
async function mesa(comensales: number) {
  const f = await setup();
  const c = await cartaDePrueba(f);
  const { ids } = await f.as("dueno").mutation(api.crearMesas, { numeros: [3, 5] });
  const qr = await f.t.run(async (ctx) => (await ctx.db.get(ids[0]))!.qrId);
  const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: ids[0], comensales });
  const { token } = await f.t.mutation(api.solicitar, { qrId: qr, dispositivo: "dispositivo-a-0001" });
  const acceso = await f.t.run(async (ctx) => (await ctx.db.query("tableAccesses").collect()).find((a) => a.sessionId === sessionId));
  await f.as("mozo").mutation(api.aceptar, { accesoId: acceso!._id });
  return { f, c, mesa3: ids[0], mesa5: ids[1], qr, token, sessionId };
}
type S = Awaited<ReturnType<typeof mesa>>;

const dividir = (s: S, partes: number) => s.f.t.mutation(api.dividir, { qrId: s.qr, token: s.token, partes });
const dividirMozo = (s: S, partes: number) => s.f.as("mozo").mutation(api.dividirMesa, { mesaId: s.mesa3, partes });
const cambiar = (s: S, comensales: number, quien: "mozo" | "cocina" = "mozo") => s.f.as(quien).mutation(api.cambiarComensales, { mesaId: s.mesa3, comensales });
const sesion = (s: S) => s.f.t.run(async (ctx) => (await ctx.db.get(s.sessionId))!);
const nombres = (s: S) => s.f.t.run(async (ctx) => (await ctx.db.query("sessionPersons").collect()).map((p) => p.nombre));
const crear = (s: S, nombre: string) => s.f.as("mozo").mutation(api.crear, { mesaId: s.mesa3, nombre });
const flan = (s: S) => ({ productId: s.c.flan, opciones: [], cantidad: 1 });
let n = 0;
const enviarA = (s: S, persona: Args) =>
  s.f.as("mozo").mutation(api.enviar, { mesaId: s.mesa3, clave: `comens-${String(++n).padStart(6, "0")}-abcdefgh`, persona, items: [flan(s)] });

describe("S12: equal parts never exceed the comensales", () => {
  it("2 comensales: dividing in 10 is INVALID_INPUT and the division stays as it was", async () => {
    const s = await mesa(2);
    await expectRejectedUnchanged(s.f, () => dividir(s, 10), "INVALID_INPUT", MSG.limite(2));
    expect((await sesion(s)).division).toBeUndefined();
    await dividir(s, 2);
    await expectRejectedUnchanged(s.f, () => dividir(s, 10), "INVALID_INPUT", MSG.limite(2));
    expect((await sesion(s)).division).toEqual({ partes: 2, pagadas: 0 });
  });

  it("1 comensal: there is no split", async () => {
    const s = await mesa(1);
    await expectRejectedUnchanged(s.f, () => dividir(s, 2), "INVALID_INPUT", MSG.sinDividir);
    await expectRejectedUnchanged(s.f, () => dividirMozo(s, 2), "INVALID_INPUT", MSG.sinDividir);
    expect((await sesion(s)).division).toBeUndefined();
  });

  it("2 comensales: 2 is accepted, 3 rejected; 2.5, 1 and 0 keep the range message", async () => {
    const s = await mesa(2);
    expect(await dividir(s, 2)).toEqual({ partes: 2, pagadas: 0, enCurso: 0, faltan: 2 });
    await expectRejectedUnchanged(s.f, () => dividir(s, 3), "INVALID_INPUT", MSG.limite(2));
    for (const partes of [0, 1, 2.5]) await expectRejectedUnchanged(s.f, () => dividir(s, partes), "INVALID_INPUT", MSG.partes);
    expect((await sesion(s)).division).toEqual({ partes: 2, pagadas: 0 });
  });

  it("50 comensales: 30 is accepted and 31 is rejected (PARTES_MAX still applies)", async () => {
    const s = await mesa(50);
    expect(await dividir(s, 30)).toMatchObject({ partes: 30 });
    await expectRejectedUnchanged(s.f, () => dividir(s, 31), "INVALID_INPUT", MSG.partes);
    expect((await sesion(s)).division).toEqual({ partes: 30, pagadas: 0 });
  });

  it("the waiter's dividirMesa has the same limit", async () => {
    const s = await mesa(2);
    await expectRejectedUnchanged(s.f, () => dividirMozo(s, 3), "INVALID_INPUT", MSG.limite(2));
    expect(await dividirMozo(s, 2)).toMatchObject({ partes: 2 });
    await expectRejectedUnchanged(s.f, () => dividirMozo(s, 10), "INVALID_INPUT", MSG.limite(2));
    expect((await sesion(s)).division).toEqual({ partes: 2, pagadas: 0 });
  });

  it("raising the comensales allows splitting in more parts", async () => {
    const s = await mesa(2);
    await expectRejectedUnchanged(s.f, () => dividir(s, 4), "INVALID_INPUT", MSG.limite(2));
    expect(await cambiar(s, 4)).toEqual({ comensales: 4 });
    expect(await dividir(s, 4)).toMatchObject({ partes: 4 });
    await expectRejectedUnchanged(s.f, () => dividirMozo(s, 5), "INVALID_INPUT", MSG.limite(4));
  });

  it("estado and estadoDeMesa expose the comensales", async () => {
    const s = await mesa(3);
    expect((await s.f.t.query(api.estado, { qrId: s.qr, token: s.token }))?.comensales).toBe(3);
    expect((await s.f.as("mozo").query(api.estadoDeMesa, { mesaId: s.mesa3 }))?.comensales).toBe(3);
    await cambiar(s, 5);
    expect((await s.f.t.query(api.estado, { qrId: s.qr, token: s.token }))?.comensales).toBe(5);
  });
});

describe("S12: the waiter changes the comensales of an open table", () => {
  it("changes it, audits it like the opening, and the diner sees it", async () => {
    const s = await mesa(2);
    expect(await cambiar(s, 6)).toEqual({ comensales: 6 });
    expect((await sesion(s)).comensales).toBe(6);
    expect((await s.f.t.query(api.sesion, { qrId: s.qr, token: s.token }))?.comensales).toBe(6);
    const filas = await s.f.t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).filter((a) => a.accion === "tables.open" && a.entidadId === String(s.sessionId)));
    expect(filas).toHaveLength(2);
    const cambio = filas.find((a) => a.antes !== null && a.antes !== undefined)!;
    expect(cambio.antes).toMatchObject({ comensales: 2 });
    expect(cambio.despues).toMatchObject({ comensales: 6 });
  });

  it("accepts 1 and 50; rejects 0, 51 and 2.5 and leaves it unchanged", async () => {
    const s = await mesa(4);
    await cambiar(s, 50);
    await cambiar(s, 1);
    await cambiar(s, 4);
    for (const v of [0, 51, 2.5, -1]) await expectRejectedUnchanged(s.f, () => cambiar(s, v), "INVALID_INPUT", MSG.comensales);
    expect((await sesion(s)).comensales).toBe(4);
  });

  it("cannot go below the fixed parts; equal to them is fine", async () => {
    const s = await mesa(5);
    await dividir(s, 4);
    await expectRejectedUnchanged(s.f, () => cambiar(s, 3), "CONFLICT", MSG.bajarPartes(4));
    expect((await sesion(s)).comensales).toBe(5);
    await cambiar(s, 4);
    expect((await sesion(s)).comensales).toBe(4);
  });

  it("cannot go below the number of names; equal to them is fine", async () => {
    const s = await mesa(5);
    for (const nombre of ["Ana", "Beto", "Cami"]) await crear(s, nombre);
    await expectRejectedUnchanged(s.f, () => cambiar(s, 2), "CONFLICT", MSG.bajarNombres(3));
    expect((await sesion(s)).comensales).toBe(5);
    await cambiar(s, 3);
    expect((await sesion(s)).comensales).toBe(3);
  });

  it("needs the permission to open tables; a table without an open session is a CONFLICT", async () => {
    const s = await mesa(3);
    await expectRejectedUnchanged(s.f, () => cambiar(s, 4, "cocina"), "FORBIDDEN", ACCESS_MSG.noPermission);
    await expectRejectedUnchanged(s.f, () => s.f.as("mozo").mutation(api.cambiarComensales, { mesaId: s.mesa5, comensales: 4 }), "CONFLICT", MSG.sinSesion);
    await s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId, motivo: "Se fueron" });
    await expectRejectedUnchanged(s.f, () => cambiar(s, 4), "CONFLICT", MSG.sinSesion);
  });
});

describe("S12: names never exceed the comensales", () => {
  it("waiter, diner and comanda: the name beyond the comensales is a CONFLICT and nothing is created", async () => {
    const s = await mesa(2);
    await crear(s, "Ana");
    await s.f.t.mutation(api.crearComensal, { qrId: s.qr, token: s.token, nombre: "Beto" });
    await expectRejectedUnchanged(s.f, () => crear(s, "Cami"), "CONFLICT", MSG.nombres(2));
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.crearComensal, { qrId: s.qr, token: s.token, nombre: "Cami" }), "CONFLICT", MSG.nombres(2));
    await expectRejectedUnchanged(s.f, () => enviarA(s, { nombre: "Cami" }), "CONFLICT", MSG.nombres(2));
    expect(await nombres(s)).toEqual(["Ana", "Beto"]);
  });

  it("at the cap an existing name is still reused by the comanda; a duplicate keeps its own error", async () => {
    const s = await mesa(1);
    await crear(s, "Ana");
    await enviarA(s, { nombre: "ana" });
    await expectRejectedUnchanged(s.f, () => crear(s, "ANA"), "CONFLICT", "Ya hay alguien con ese nombre en la mesa.");
    expect(await nombres(s)).toEqual(["Ana"]);
  });

  it("raising the comensales allows one more name", async () => {
    const s = await mesa(1);
    await crear(s, "Ana");
    await expectRejectedUnchanged(s.f, () => crear(s, "Beto"), "CONFLICT", MSG.nombres(1));
    await cambiar(s, 2);
    await crear(s, "Beto");
    expect(await nombres(s)).toEqual(["Ana", "Beto"]);
  });

  it("with 50 comensales the cap of 30 names still applies", async () => {
    const s = await mesa(50);
    for (let i = 1; i <= 30; i++) await crear(s, `P${i}`);
    await expectRejectedUnchanged(s.f, () => crear(s, "P31"), "CONFLICT", "La mesa ya tiene el máximo de 30 personas.");
  });
});
