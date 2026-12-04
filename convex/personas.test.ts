// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import type { Id } from "./_generated/dataModel";
import { api as d, base, enviar, flan, milanesa, salon as salonBase } from "./_test/descuentos.helper";
import { expectRejectedUnchanged, type Fixture } from "./_test/access.fixture";

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);

type ItemPersona = { itemId: Id<"orderItems">; nombre: string; cantidad: number; monto: number; compartido: boolean; bonificado: boolean; pagado: boolean; enProceso: boolean; falta: number };
type PorPersona = {
  personas: { id: Id<"sessionPersons">; nombre: string; items: ItemPersona[]; subtotal: number; falta: number }[];
  sinAsignar: { itemId: Id<"orderItems">; nombre: string; neto: number; bonificado: boolean; pagado: boolean }[];
};
type Cuenta = { items: unknown[]; consumo: number; descuentos: number; pagado: number; enProceso: number; saldo: number; porPersona?: PorPersona };

const api = {
  ...d,
  crear: mut<{ id: Id<"sessionPersons"> }>("personas:crear"),
  crearComensal: mut<{ id: Id<"sessionPersons"> }>("personas:crearComensal"),
  asignar: mut("personas:asignar"),
  asignarComensal: mut("personas:asignarComensal"),
  asignarComensalConjunto: mut("personas:asignarComensalConjunto"),
  pedirPago: mut("pagosMesa:pedirPago"),
  solicitar: mut<{ ok: true; token: string }>("mesas:solicitar"),
  aceptar: mut("mesas:aceptar"),
  cuentaMozo: qry<Cuenta | null>("comandas:cuenta"),
  cuentaComensal: qry<Cuenta | null>("mesas:cuenta"),
};

const MSG = {
  vacio: "El nombre no puede estar vacío.",
  largo: "El nombre tiene hasta 30 caracteres.",
  repetido: "Ya hay alguien con ese nombre en la mesa.",
  sinSesion: "La mesa no está abierta.",
  anulado: "Ese ítem está anulado: no se le puede asignar a nadie.",
  pagado: "Ese ítem ya está pagado, total o parcialmente: no se puede cambiar a quién se le asigna.",
  enPago: "Ese ítem tiene un pago en curso: no se puede cambiar a quién se le asigna.",
  persona: "Esa persona no es de esta mesa.",
  permiso: "No tenés permiso para esto",
  tope: "La mesa ya tiene el máximo de 30 personas.",
};

async function mesa() {
  const s = await salonBase();
  const qr = await s.f.t.run(async (ctx) => Promise.all([s.mesa3, s.mesa5].map(async (id) => (await ctx.db.get(id))!.qrId)));
  return { ...s, qr3: qr[0], qr5: qr[1] };
}

async function comensal(f: Fixture, qrId: string, dispositivo = "dispositivo-a-0001") {
  const r = await f.t.mutation(api.solicitar, { qrId, dispositivo });
  const acceso = await f.t.run(async (ctx) =>
    (await ctx.db.query("tableAccesses").collect()).find((a) => a.dispositivo === dispositivo && a.estado === "pendiente"),
  );
  await f.as("mozo").mutation(api.aceptar, { accesoId: acceso!._id });
  return r.token;
}

const persona = async (f: Fixture, mesaId: Id<"tables">, nombre: string) => (await f.as("mozo").mutation(api.crear, { mesaId, nombre })).id;
const cuentaDe = async (f: Fixture, mesaId: Id<"tables">) => (await f.as("mozo").query(api.cuentaMozo, { mesaId }))!;
const itemId = async (f: Fixture, orderId: Id<"orders">, i = 0) =>
  (await f.t.run(async (ctx) => (await ctx.db.query("orderItems").collect()).filter((x) => x.orderId === orderId)))[i]._id;
const asignar = (f: Fixture, mesaId: Id<"tables">, id: Id<"orderItems">, personaIds: Id<"sessionPersons">[]) =>
  f.as("mozo").mutation(api.asignar, { mesaId, itemId: id, personaIds });
const aguaItem = (c: { agua: Id<"products"> }) => ({ productId: c.agua, opciones: [], cantidad: 1 });
/** One milanesa jugosa + queso = $ 9.000 (the pizza of S5). */
const pizza = (c: Parameters<typeof milanesa>[0]) => ({ ...milanesa(c), cantidad: 1 });
const subtotales = (b: PorPersona) => b.personas.map((p) => p.subtotal);

describe("S2: personas de la sesión", () => {
  it("the waiter creates a trimmed name and the bill lists it", async () => {
    const { f, mesa3 } = await mesa();
    const { id } = await f.as("mozo").mutation(api.crear, { mesaId: mesa3, nombre: "  María " });
    expect((await cuentaDe(f, mesa3)).porPersona).toEqual({ personas: [{ id, nombre: "María", items: [], subtotal: 0, falta: 0 }], sinAsignar: [] });
  });

  it("accepts 1 and 30 chars and rejects empty, blank and 31 chars, leaving the people unchanged", async () => {
    const { f, mesa3 } = await mesa();
    await persona(f, mesa3, "a");
    await persona(f, mesa3, "b".repeat(30));
    for (const nombre of ["", "   "]) {
      await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.crear, { mesaId: mesa3, nombre }), "INVALID_INPUT", MSG.vacio);
    }
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.crear, { mesaId: mesa3, nombre: "c".repeat(31) }), "INVALID_INPUT", MSG.largo);
    expect((await cuentaDe(f, mesa3)).porPersona!.personas.map((p) => p.nombre)).toEqual(["a", "b".repeat(30)]);
  });

  it("rejects a duplicate ignoring case and spaces, but the same name is free in another session", async () => {
    const { f, mesa3, mesa5 } = await mesa();
    await persona(f, mesa3, "María");
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.crear, { mesaId: mesa3, nombre: " MARÍA " }), "CONFLICT", MSG.repetido);
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 2 });
    await persona(f, mesa5, "María");
  });

  it("rejects a closed session and a table without session", async () => {
    const { f, mesa3, mesa5, sessionId } = await mesa();
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.crear, { mesaId: mesa5, nombre: "Ana" }), "CONFLICT", MSG.sinSesion);
    await f.as("mozo").mutation(api.cerrar, { sessionId, motivo: "Se fueron" });
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.crear, { mesaId: mesa3, nombre: "Ana" }), "CONFLICT", MSG.sinSesion);
  });

  it("needs the comanda permission", async () => {
    const { f, mesa3 } = await mesa();
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(api.crear, { mesaId: mesa3, nombre: "Ana" }), "FORBIDDEN", MSG.permiso);
  });

  it("a diner with a valid access creates a person; an invalid token is rejected", async () => {
    const { f, mesa3, qr3 } = await mesa();
    const token = await comensal(f, qr3);
    const { id } = await f.t.mutation(api.crearComensal, { qrId: qr3, token, nombre: "Lauti" });
    expect((await f.t.query(api.cuentaComensal, { qrId: qr3, token }))!.porPersona!.personas).toEqual([{ id, nombre: "Lauti", items: [], subtotal: 0, falta: 0 }]);
    await expectRejectedUnchanged(f, () => f.t.mutation(api.crearComensal, { qrId: qr3, token: "x".repeat(40), nombre: "Intruso" }), "NOT_FOUND");
    await expectRejectedUnchanged(f, () => f.t.mutation(api.crearComensal, { qrId: qr3, token, nombre: " lauti" }), "CONFLICT", MSG.repetido);
    await expectRejectedUnchanged(f, () => f.t.mutation(api.crearComensal, { qrId: qr3, token, nombre: "  " }), "INVALID_INPUT", MSG.vacio);
    expect((await cuentaDe(f, mesa3)).porPersona!.personas).toHaveLength(1);
  });

  it("a diner of another table cannot create people here", async () => {
    const { f, mesa3, mesa5, qr3, qr5 } = await mesa();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 2 });
    const token = await comensal(f, qr5);
    await expectRejectedUnchanged(f, () => f.t.mutation(api.crearComensal, { qrId: qr3, token, nombre: "Otra" }), "NOT_FOUND");
    expect((await cuentaDe(f, mesa3)).porPersona).toBeUndefined();
  });
});

describe("S2: tope de 30 personas por sesión", () => {
  const llenar = async (f: Fixture, mesaId: Id<"tables">, n: number) => {
    for (let i = 1; i <= n; i++) await persona(f, mesaId, `P${i}`);
  };
  const cuantas = async (f: Fixture, mesaId: Id<"tables">) => (await cuentaDe(f, mesaId)).porPersona!.personas.length;

  it("accepts the 30th person and rejects the 31st with nothing created (waiter, diner and comanda)", async () => {
    const { f, c, mesa3, qr3 } = await mesa();
    const token = await comensal(f, qr3);
    await llenar(f, mesa3, 29);
    await f.t.mutation(api.crearComensal, { qrId: qr3, token, nombre: "P30" });
    expect(await cuantas(f, mesa3)).toBe(30);
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.crear, { mesaId: mesa3, nombre: "P31" }), "CONFLICT", MSG.tope);
    await expectRejectedUnchanged(f, () => f.t.mutation(api.crearComensal, { qrId: qr3, token, nombre: "P31" }), "CONFLICT", MSG.tope);
    await expectRejectedUnchanged(
      f,
      () => f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: "persona-0009-abcdefgh", persona: { nombre: "P31" }, items: [flan(c)] }),
      "CONFLICT",
      MSG.tope,
    );
    expect(await cuantas(f, mesa3)).toBe(30);
  });

  it("at the cap an existing name is still reused by the comanda, and a duplicate keeps its own error", async () => {
    const { f, c, mesa3 } = await mesa();
    await llenar(f, mesa3, 30);
    await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: "persona-0010-abcdefgh", persona: { nombre: "p7" }, items: [flan(c)] });
    expect(await cuantas(f, mesa3)).toBe(30);
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.crear, { mesaId: mesa3, nombre: "P7" }), "CONFLICT", MSG.repetido);
  });

  it("the cap is per session", async () => {
    const { f, mesa3, mesa5 } = await mesa();
    await llenar(f, mesa3, 30);
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 2 });
    await persona(f, mesa5, "P1");
  });
});

describe("S2: la comanda a nombre de", () => {
  it("creates a new name in the same call and assigns all the items to it", async () => {
    const { f, c, mesa3 } = await mesa();
    await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: "persona-0001-abcdefgh", persona: { nombre: " Pepito " }, items: [flan(c), pizza(c)] });
    const b = (await cuentaDe(f, mesa3)).porPersona!;
    expect(b.personas).toHaveLength(1);
    expect(b.personas[0]).toMatchObject({ nombre: "Pepito", subtotal: 1200000 });
    expect(b.personas[0].items.map((i) => i.monto)).toEqual([300000, 900000]);
    expect(b.sinAsignar).toEqual([]);
  });

  it("an existing person by id or by name is reused; a per-item person overrides the comanda one", async () => {
    const { f, c, mesa3 } = await mesa();
    const maria = await persona(f, mesa3, "María");
    await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: "persona-0002-abcdefgh", persona: { id: maria }, items: [flan(c), { ...pizza(c), persona: { nombre: "pepito" } }] });
    await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: "persona-0003-abcdefgh", persona: { nombre: "MARÍA" }, items: [flan(c)] });
    const b = (await cuentaDe(f, mesa3)).porPersona!;
    expect(b.personas.map((p) => [p.nombre, p.subtotal])).toEqual([["María", 600000], ["pepito", 900000]]);
  });

  it("without a person the comanda stays unassigned, as today", async () => {
    const { f, c, mesa3 } = await mesa();
    await persona(f, mesa3, "Ana");
    await enviar(f, mesa3, [flan(c)]);
    expect((await cuentaDe(f, mesa3)).porPersona!.sinAsignar).toHaveLength(1);
  });

  it("rejects an invalid name or a foreign person and stores no order or person", async () => {
    const { f, c, mesa3, mesa5 } = await mesa();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 2 });
    const ajena = await persona(f, mesa5, "Ajena");
    const call = (p: Args, clave: string, item: Args = {}) => () =>
      f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave, persona: p, items: [{ ...flan(c), ...item }] });
    await expectRejectedUnchanged(f, call({ nombre: "  " }, "persona-0004-abcdefgh"), "INVALID_INPUT", MSG.vacio);
    await expectRejectedUnchanged(f, call({ nombre: "x".repeat(31) }, "persona-0005-abcdefgh"), "INVALID_INPUT", MSG.largo);
    await expectRejectedUnchanged(f, call({ id: ajena }, "persona-0006-abcdefgh"), "INVALID_INPUT", MSG.persona);
    await expectRejectedUnchanged(f, call({ nombre: "Ok" }, "persona-0007-abcdefgh", { persona: { id: ajena } }), "INVALID_INPUT", MSG.persona);
  });

  it("a retry with the same clave returns the same order and creates no second person", async () => {
    const { f, c, mesa3 } = await mesa();
    const args = { mesaId: mesa3, clave: "persona-0008-abcdefgh", persona: { nombre: "Ana" }, items: [flan(c)] };
    const a = await f.as("mozo").mutation(api.enviar, args);
    const b = await f.as("mozo").mutation(api.enviar, args);
    expect(b.id).toBe(a.id);
    expect((await cuentaDe(f, mesa3)).porPersona!.personas).toHaveLength(1);
  });
});

describe("S3 S4: asignar y cuenta por persona", () => {
  it("S5 pizza of $9.000 split by 2 and by 4 people is exact", async () => {
    const { f, c, mesa3 } = await mesa();
    const it = await itemId(f, await enviar(f, mesa3, [pizza(c)]));
    const ps = [await persona(f, mesa3, "A"), await persona(f, mesa3, "B"), await persona(f, mesa3, "C"), await persona(f, mesa3, "D")];
    await asignar(f, mesa3, it, ps.slice(0, 2));
    let b = (await cuentaDe(f, mesa3)).porPersona!;
    expect(subtotales(b)).toEqual([450000, 450000, 0, 0]);
    expect(b.personas[0].items).toEqual([{ itemId: it, nombre: "Milanesa", opciones: ["Jugosa", "Queso"], cantidad: 1, monto: 450000, compartido: true, bonificado: false, pagado: false, enProceso: false, falta: 450000 }]);
    await asignar(f, mesa3, it, ps);
    b = (await cuentaDe(f, mesa3)).porPersona!;
    expect(subtotales(b)).toEqual([225000, 225000, 225000, 225000]);
    expect(b.sinAsignar).toEqual([]);
  });

  it("with a 15 % discount the split of the pizza is exact and adds to the net", async () => {
    const { f, c, mesa3 } = await mesa();
    const it = await itemId(f, await enviar(f, mesa3, [pizza(c)]));
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno));
    const ps = [await persona(f, mesa3, "A"), await persona(f, mesa3, "B"), await persona(f, mesa3, "C"), await persona(f, mesa3, "D")];
    await asignar(f, mesa3, it, ps.slice(0, 2));
    let cu = await cuentaDe(f, mesa3);
    expect(subtotales(cu.porPersona!)).toEqual([382500, 382500, 0, 0]);
    await asignar(f, mesa3, it, ps);
    cu = await cuentaDe(f, mesa3);
    expect(subtotales(cu.porPersona!)).toEqual([191250, 191250, 191250, 191250]);
    expect(cu.consumo - cu.descuentos).toBe(765000);
  });

  it("unassigned items are split equally among all the people and listed as sin asignar", async () => {
    const { f, c, mesa3 } = await mesa();
    const o = await enviar(f, mesa3, [flan(c), aguaItem(c)]);
    const [a, b, c3] = [await persona(f, mesa3, "A"), await persona(f, mesa3, "B"), await persona(f, mesa3, "C")];
    await asignar(f, mesa3, await itemId(f, o, 1), [b]);
    const cu = await cuentaDe(f, mesa3);
    const r = cu.porPersona!;
    expect(r.personas.map((p) => [p.id, p.subtotal])).toEqual([[a, 100000], [b, 250000], [c3, 100000]]);
    expect(r.sinAsignar).toEqual([expect.objectContaining({ nombre: "Flan", neto: 300000, bonificado: false })]);
    expect(r.personas[0].items).toEqual([expect.objectContaining({ nombre: "Flan", monto: 100000, compartido: true })]);
    expect(subtotales(r).reduce((s, x) => s + x, 0)).toBe(cu.consumo - cu.descuentos);
  });

  it("subtotals add up to the total minus voided items, with odd cents", async () => {
    const { f, c, mesa3 } = await mesa();
    const o1 = await enviar(f, mesa3, [flan(c), pizza(c)]);
    const o2 = await enviar(f, mesa3, [aguaItem(c), flan(c)]);
    const [a, b, c3] = [await persona(f, mesa3, "A"), await persona(f, mesa3, "B"), await persona(f, mesa3, "C")];
    await asignar(f, mesa3, await itemId(f, o1, 1), [c3, a, b]);
    await asignar(f, mesa3, await itemId(f, o2, 0), [a, b]);
    await f.as("encargado").mutation(api.anularItem, { itemId: await itemId(f, o2, 1), motivo: "Error" });
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { valor: 7 }));
    const cu = await cuentaDe(f, mesa3);
    expect(subtotales(cu.porPersona!).reduce((s, x) => s + x, 0)).toBe(cu.consumo - cu.descuentos);
    expect(cu.porPersona!.sinAsignar.map((i) => i.nombre)).toEqual(["Flan"]);
  });

  it("S8 a bonificado item is flagged and never adds to anyone", async () => {
    const { f, c, mesa3 } = await mesa();
    const o = await enviar(f, mesa3, [flan(c), aguaItem(c)]);
    const [a] = [await persona(f, mesa3, "A"), await persona(f, mesa3, "B")];
    const flanId = await itemId(f, o, 0);
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { alcance: "item", itemId: flanId, tipo: "monto", valor: 300000 }));
    await asignar(f, mesa3, flanId, [a]);
    const cu = await cuentaDe(f, mesa3);
    expect(subtotales(cu.porPersona!)).toEqual([75000, 75000]);
    expect(cu.porPersona!.personas[0].items.map((i) => [i.nombre, i.monto, i.bonificado])).toEqual([["Flan", 0, true], ["Agua", 75000, false]]);
    expect(cu.porPersona!.personas[1].items.map((i) => i.nombre)).toEqual(["Agua"]);
    expect(cu.porPersona!.sinAsignar.map((i) => i.nombre)).toEqual(["Agua"]);
  });

  it("reassigning replaces the people, removes duplicates and an empty list leaves it sin asignar", async () => {
    const { f, c, mesa3 } = await mesa();
    const it = await itemId(f, await enviar(f, mesa3, [flan(c)]));
    const [a, b] = [await persona(f, mesa3, "A"), await persona(f, mesa3, "B")];
    await asignar(f, mesa3, it, [a, a]);
    expect(subtotales((await cuentaDe(f, mesa3)).porPersona!)).toEqual([300000, 0]);
    await asignar(f, mesa3, it, [b]);
    expect(subtotales((await cuentaDe(f, mesa3)).porPersona!)).toEqual([0, 300000]);
    await asignar(f, mesa3, it, []);
    const r = (await cuentaDe(f, mesa3)).porPersona!;
    expect(subtotales(r)).toEqual([150000, 150000]);
    expect(r.sinAsignar).toHaveLength(1);
  });

  it("a diner claims and shares items with a valid access", async () => {
    const { f, c, mesa3, qr3 } = await mesa();
    const it = await itemId(f, await enviar(f, mesa3, [pizza(c)]));
    const token = await comensal(f, qr3);
    const [a, b] = [await persona(f, mesa3, "A"), await persona(f, mesa3, "B")];
    await f.t.mutation(api.asignarComensal, { qrId: qr3, token, itemId: it, personaId: a, accion: "sumar" });
    await f.t.mutation(api.asignarComensal, { qrId: qr3, token, itemId: it, personaId: b, accion: "sumar" });
    expect(subtotales((await f.t.query(api.cuentaComensal, { qrId: qr3, token }))!.porPersona!)).toEqual([450000, 450000]);
  });

  it("two diners adding different people to the same item keep both, and the waiter list is untouched", async () => {
    const { f, c, mesa3, qr3 } = await mesa();
    const it = await itemId(f, await enviar(f, mesa3, [pizza(c)]));
    const t1 = await comensal(f, qr3, "dispositivo-a-0001");
    const t2 = await comensal(f, qr3, "dispositivo-b-0002");
    const [a, b, c3] = [await persona(f, mesa3, "A"), await persona(f, mesa3, "B"), await persona(f, mesa3, "C")];
    expect(await f.t.mutation(api.asignarComensal, { qrId: qr3, token: t1, itemId: it, personaId: a, accion: "sumar" })).toEqual({ personaIds: [a] });
    expect(await f.t.mutation(api.asignarComensal, { qrId: qr3, token: t2, itemId: it, personaId: b, accion: "sumar" })).toEqual({ personaIds: [a, b] });
    expect(subtotales((await cuentaDe(f, mesa3)).porPersona!)).toEqual([450000, 450000, 0]);
    await asignar(f, mesa3, it, [c3]);
    expect(subtotales((await cuentaDe(f, mesa3)).porPersona!)).toEqual([0, 0, 900000]);
  });

  it("add and remove are idempotent and return the current list", async () => {
    const { f, c, mesa3, qr3 } = await mesa();
    const it = await itemId(f, await enviar(f, mesa3, [pizza(c)]));
    const token = await comensal(f, qr3);
    const [a, b] = [await persona(f, mesa3, "A"), await persona(f, mesa3, "B")];
    const op = (personaId: Id<"sessionPersons">, accion: "sumar" | "quitar") => f.t.mutation(api.asignarComensal, { qrId: qr3, token, itemId: it, personaId, accion });
    expect(await op(b, "quitar")).toEqual({ personaIds: [] });
    expect(await op(a, "sumar")).toEqual({ personaIds: [a] });
    const antes = await f.snapshot();
    expect(await op(a, "sumar")).toEqual({ personaIds: [a] });
    expect(await op(b, "quitar")).toEqual({ personaIds: [a] });
    expect(await f.snapshot()).toEqual(antes);
    await op(b, "sumar");
    expect(await op(a, "quitar")).toEqual({ personaIds: [b] });
    expect(await op(b, "quitar")).toEqual({ personaIds: [] });
    expect((await cuentaDe(f, mesa3)).porPersona!.sinAsignar).toHaveLength(1);
  });

  it("add and remove reject a person of another session", async () => {
    const { f, c, mesa3, mesa5, qr3 } = await mesa();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 2 });
    const it = await itemId(f, await enviar(f, mesa3, [flan(c)]));
    const ajena = await persona(f, mesa5, "Z");
    const token = await comensal(f, qr3);
    for (const accion of ["sumar", "quitar"]) {
      await expectRejectedUnchanged(f, () => f.t.mutation(api.asignarComensal, { qrId: qr3, token, itemId: it, personaId: ajena, accion }), "INVALID_INPUT", MSG.persona);
    }
  });

  it("with no people the bill has exactly the existing shape", async () => {
    const { f, c, mesa3, qr3 } = await mesa();
    await enviar(f, mesa3, [flan(c)]);
    const token = await comensal(f, qr3);
    for (const cu of [await cuentaDe(f, mesa3), (await f.t.query(api.cuentaComensal, { qrId: qr3, token }))!]) {
      expect(Object.keys(cu).sort()).toEqual(["consumo", "descuentos", "enProceso", "items", "pagado", "saldo"]);
      expect(Object.keys(cu.items[0] as object).sort()).toEqual(["anulado", "cantidad", "descuento", "enProceso", "falta", "itemId", "libre", "nombre", "opciones", "pagado", "precioUnitario", "subtotal"]);
    }
  });
});

describe("S3: rechazos de la asignación", () => {
  it("rejects a voided item with its message and changes nothing", async () => {
    const { f, c, mesa3 } = await mesa();
    const it = await itemId(f, await enviar(f, mesa3, [flan(c)]));
    const a = await persona(f, mesa3, "A");
    await f.as("encargado").mutation(api.anularItem, { itemId: it, motivo: "Error" });
    await expectRejectedUnchanged(f, () => asignar(f, mesa3, it, [a]), "CONFLICT", MSG.anulado);
  });

  it("rejects another session's item (waiter and diner) and a person of another session", async () => {
    const { f, c, mesa3, mesa5, qr3 } = await mesa();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 2 });
    const ajeno = await itemId(f, await enviar(f, mesa5, [flan(c)]));
    const propio = await itemId(f, await enviar(f, mesa3, [flan(c)]));
    const a = await persona(f, mesa3, "A");
    const ajena = await persona(f, mesa5, "Z");
    const token = await comensal(f, qr3);
    await expectRejectedUnchanged(f, () => asignar(f, mesa3, ajeno, [a]), "NOT_FOUND");
    await expectRejectedUnchanged(f, () => f.t.mutation(api.asignarComensal, { qrId: qr3, token, itemId: ajeno, personaId: a, accion: "sumar" }), "NOT_FOUND");
    await expectRejectedUnchanged(f, () => asignar(f, mesa3, propio, [ajena]), "INVALID_INPUT", MSG.persona);
  });

  it("rejects an invalid diner token and a closed session", async () => {
    const { f, c, mesa3, qr3, sessionId } = await mesa();
    const it = await itemId(f, await enviar(f, mesa3, [flan(c)]));
    const a = await persona(f, mesa3, "A");
    const token = await comensal(f, qr3);
    await expectRejectedUnchanged(f, () => f.t.mutation(api.asignarComensal, { qrId: qr3, token: "x".repeat(40), itemId: it, personaId: a, accion: "sumar" }), "NOT_FOUND");
    await f.as("mozo").mutation(api.cerrar, { sessionId, motivo: "Se fueron" });
    await expectRejectedUnchanged(f, () => asignar(f, mesa3, it, [a]), "CONFLICT", MSG.sinSesion);
    await expectRejectedUnchanged(f, () => f.t.mutation(api.asignarComensal, { qrId: qr3, token, itemId: it, personaId: a, accion: "sumar" }), "NOT_FOUND");
  });

  it("the diner add and remove keep the guards: voided, paid and in process", async () => {
    const { f, c, mesa3, qr3 } = await mesa();
    const o1 = await enviar(f, mesa3, [flan(c)]);
    const o2 = await enviar(f, mesa3, [flan(c)]);
    const a = await persona(f, mesa3, "A");
    const token = await comensal(f, qr3);
    const op = (itemId: Id<"orderItems">, accion: "sumar" | "quitar") => () => f.t.mutation(api.asignarComensal, { qrId: qr3, token, itemId, personaId: a, accion });
    const [i1, i2] = [await itemId(f, o1), await itemId(f, o2)];
    const pago = (orderId: Id<"orders">, monto: number, estado: "approved" | "pending") =>
      f.t.run((ctx) => ctx.db.insert("payments", { orderId, monto, moneda: "ARS", medio: "efectivo", estado, idempotencyKey: `k-${Math.random()}`, creadoEn: 1, actualizadoEn: 1 }));
    await f.as("encargado").mutation(api.anularItem, { itemId: i2, motivo: "Error" });
    await expectRejectedUnchanged(f, op(i2, "sumar"), "CONFLICT", MSG.anulado);
    await expectRejectedUnchanged(f, op(i2, "quitar"), "CONFLICT", MSG.anulado);
    await pago(o1, 300000, "approved");
    await expectRejectedUnchanged(f, op(i1, "sumar"), "CONFLICT", MSG.pagado);
    await expectRejectedUnchanged(f, op(i1, "quitar"), "CONFLICT", MSG.pagado);
  });

  it("the diner add is rejected while a payment in process reserves that item (pago-por-items T2)", async () => {
    const { f, c, mesa3, qr3 } = await mesa();
    const o = await enviar(f, mesa3, [flan(c)]);
    const a = await persona(f, mesa3, "A");
    const token = await comensal(f, qr3);
    const it = await itemId(f, o);
    await f.t.mutation(api.pedirPago, { qrId: qr3, token, clave: "reserva-item-0000001", medio: "efectivo", forma: "items", seleccion: [{ itemId: it, numerador: 1, denominador: 1 }] });
    await expectRejectedUnchanged(f, () => f.t.mutation(api.asignarComensal, { qrId: qr3, token, itemId: it, personaId: a, accion: "sumar" }), "CONFLICT", MSG.enPago);
  });

  it("rejects a paid item and an item reserved by a payment in progress, but not the others", async () => {
    const { f, c, mesa3, qr3 } = await mesa();
    const token = await comensal(f, qr3);
    const o1 = await enviar(f, mesa3, [flan(c)]);
    const o2 = await enviar(f, mesa3, [flan(c)]);
    const a = await persona(f, mesa3, "A");
    const pago = (orderId: Id<"orders">, monto: number, estado: "approved" | "pending") =>
      f.t.run((ctx) =>
        ctx.db.insert("payments", { orderId, monto, moneda: "ARS", medio: "efectivo", estado, idempotencyKey: `k-${Math.random()}`, creadoEn: 1, actualizadoEn: 1 }),
      );
    const pagado = await itemId(f, o1);
    const libre = await itemId(f, o2);
    await pago(o1, 300000, "approved");
    await expectRejectedUnchanged(f, () => asignar(f, mesa3, pagado, [a]), "CONFLICT", MSG.pagado);
    await asignar(f, mesa3, libre, [a]);
    // A payment in process on the other order (no coverage of this item) does not block it any more.
    await pago(o2, 100000, "pending");
    await asignar(f, mesa3, libre, []);
    await f.t.mutation(api.pedirPago, { qrId: qr3, token, clave: "reserva-item-0000002", medio: "efectivo", forma: "items", seleccion: [{ itemId: libre, numerador: 1, denominador: 2 }] });
    await expectRejectedUnchanged(f, () => asignar(f, mesa3, libre, []), "CONFLICT", MSG.enPago);
  });

  it("needs the comanda permission", async () => {
    const { f, c, mesa3 } = await mesa();
    const it = await itemId(f, await enviar(f, mesa3, [flan(c)]));
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(api.asignar, { mesaId: mesa3, itemId: it, personaIds: [] }), "FORBIDDEN", MSG.permiso);
  });
});

describe("S2 S3: el comensal fija de una vez los nombres de un ítem (Pedidos)", () => {
  const conjunto = (f: Fixture, qrId: string, token: string, id: Id<"orderItems">, personaIds: Id<"sessionPersons">[], esperado?: Id<"sessionPersons">[]) =>
    f.t.mutation(api.asignarComensalConjunto, { qrId, token, itemId: id, personaIds, ...(esperado === undefined ? {} : { esperado }) });
  const pago = (f: Fixture, orderId: Id<"orders">, monto: number, estado: "approved" | "pending") =>
    f.t.run((ctx) => ctx.db.insert("payments", { orderId, monto, moneda: "ARS", medio: "efectivo", estado, idempotencyKey: `k-${Math.random()}`, creadoEn: 1, actualizadoEn: 1 }));

  it("sets an arbitrary set, dedupes, and [] leaves it for everyone", async () => {
    const { f, c, mesa3, qr3 } = await mesa();
    const it = await itemId(f, await enviar(f, mesa3, [flan(c)]));
    const [a, b] = [await persona(f, mesa3, "A"), await persona(f, mesa3, "B")];
    const token = await comensal(f, qr3);
    await conjunto(f, qr3, token, it, [a, b, a]);
    expect(subtotales((await cuentaDe(f, mesa3)).porPersona!)).toEqual([150000, 150000]);
    await conjunto(f, qr3, token, it, [b]);
    expect(subtotales((await cuentaDe(f, mesa3)).porPersona!)).toEqual([0, 300000]);
    await conjunto(f, qr3, token, it, []);
    expect((await cuentaDe(f, mesa3)).porPersona!.sinAsignar).toHaveLength(1);
  });

  it("rejects a wrong token, another session's item and person, changing nothing", async () => {
    const { f, c, mesa3, mesa5, qr3 } = await mesa();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 2 });
    const ajeno = await itemId(f, await enviar(f, mesa5, [flan(c)]));
    const propio = await itemId(f, await enviar(f, mesa3, [flan(c)]));
    const a = await persona(f, mesa3, "A");
    const ajena = await persona(f, mesa5, "Z");
    const token = await comensal(f, qr3);
    await expectRejectedUnchanged(f, () => conjunto(f, qr3, "x".repeat(40), propio, [a]), "NOT_FOUND");
    await expectRejectedUnchanged(f, () => conjunto(f, qr3, token, ajeno, [a]), "NOT_FOUND");
    await expectRejectedUnchanged(f, () => conjunto(f, qr3, token, propio, [ajena]), "INVALID_INPUT", MSG.persona);
  });

  it("rejects voided, paid and reserved (partly or whole) items", async () => {
    const { f, c, mesa3, qr3 } = await mesa();
    const o1 = await enviar(f, mesa3, [flan(c)]);
    const o2 = await enviar(f, mesa3, [flan(c)]);
    const o4 = await enviar(f, mesa3, [flan(c)]);
    const a = await persona(f, mesa3, "A");
    const token = await comensal(f, qr3);
    const [i1, i2, i4] = [await itemId(f, o1), await itemId(f, o2), await itemId(f, o4)];
    await f.as("encargado").mutation(api.anularItem, { itemId: i2, motivo: "Error" });
    await expectRejectedUnchanged(f, () => conjunto(f, qr3, token, i2, [a]), "CONFLICT", MSG.anulado);
    await pago(f, o1, 300000, "approved");
    await expectRejectedUnchanged(f, () => conjunto(f, qr3, token, i1, [a]), "CONFLICT", MSG.pagado);
    await f.t.mutation(api.pedirPago, { qrId: qr3, token, clave: "reserva-item-0000009", medio: "efectivo", forma: "items", seleccion: [{ itemId: i4, numerador: 1, denominador: 1 }] });
    await expectRejectedUnchanged(f, () => conjunto(f, qr3, token, i4, [a]), "CONFLICT", MSG.enPago);
  });

  it("esperado: matches as a set; a mismatch is a CONFLICT and writes nothing", async () => {
    const { f, c, mesa3, qr3 } = await mesa();
    const it = await itemId(f, await enviar(f, mesa3, [flan(c)]));
    const [a, b] = [await persona(f, mesa3, "A"), await persona(f, mesa3, "B")];
    const token = await comensal(f, qr3);
    await conjunto(f, qr3, token, it, [a, b], []);
    await conjunto(f, qr3, token, it, [b], [b, a]);
    await expectRejectedUnchanged(f, () => conjunto(f, qr3, token, it, [a], [a, b]), "CONFLICT", "Alguien cambió de quién es este ítem; revisalo.");
    expect(subtotales((await cuentaDe(f, mesa3)).porPersona!)).toEqual([0, 300000]);
  });
});

describe("S3: esperado (sin pisar un cambio de otro)", () => {
  const conEsperado = (f: Fixture, mesaId: Id<"tables">, id: Id<"orderItems">, personaIds: Id<"sessionPersons">[], esperado: Id<"sessionPersons">[]) =>
    f.as("mozo").mutation(api.asignar, { mesaId, itemId: id, personaIds, esperado });
  const CAMBIO = "Alguien cambió de quién es este ítem; revisalo.";

  it("with esperado equal to the current list (as a set, any order) it replaces it as always", async () => {
    const { f, c, mesa3 } = await mesa();
    const it = await itemId(f, await enviar(f, mesa3, [flan(c)]));
    const [a, b] = [await persona(f, mesa3, "A"), await persona(f, mesa3, "B")];
    await asignar(f, mesa3, it, [a, b]);
    await conEsperado(f, mesa3, it, [b], [b, a]);
    expect(subtotales((await cuentaDe(f, mesa3)).porPersona!)).toEqual([0, 300000]);
    await conEsperado(f, mesa3, it, [], [b]);
    expect((await cuentaDe(f, mesa3)).porPersona!.sinAsignar).toHaveLength(1);
  });

  it("an empty esperado matches an unassigned item", async () => {
    const { f, c, mesa3 } = await mesa();
    const it = await itemId(f, await enviar(f, mesa3, [flan(c)]));
    const a = await persona(f, mesa3, "A");
    await persona(f, mesa3, "B");
    await conEsperado(f, mesa3, it, [a], []);
    expect(subtotales((await cuentaDe(f, mesa3)).porPersona!)).toEqual([300000, 0]);
  });

  it("when somebody changed the item meanwhile it is a CONFLICT and nothing is written", async () => {
    const { f, c, mesa3, qr3 } = await mesa();
    const it = await itemId(f, await enviar(f, mesa3, [flan(c)]));
    const [a, b] = [await persona(f, mesa3, "A"), await persona(f, mesa3, "B")];
    const token = await comensal(f, qr3);
    await f.t.mutation(api.asignarComensal, { qrId: qr3, token, itemId: it, personaId: b, accion: "sumar" });
    await expectRejectedUnchanged(f, () => conEsperado(f, mesa3, it, [a], []), "CONFLICT", CAMBIO);
    await expectRejectedUnchanged(f, () => conEsperado(f, mesa3, it, [], [a]), "CONFLICT", CAMBIO);
    expect(subtotales((await cuentaDe(f, mesa3)).porPersona!)).toEqual([0, 300000]);
  });

  it("PRESERVE: without esperado the list is replaced whatever it was", async () => {
    const { f, c, mesa3 } = await mesa();
    const it = await itemId(f, await enviar(f, mesa3, [flan(c)]));
    const [a, b] = [await persona(f, mesa3, "A"), await persona(f, mesa3, "B")];
    await asignar(f, mesa3, it, [b]);
    await asignar(f, mesa3, it, [a]);
    expect(subtotales((await cuentaDe(f, mesa3)).porPersona!)).toEqual([300000, 0]);
  });
});

describe("L18: quién pidió un ítem (pedidoPor) sobrevive a reasignar", () => {
  const pedidoPor = async (f: Fixture, mesaId: Id<"tables">, qrId?: string, token?: string) => {
    const cu = qrId === undefined ? await cuentaDe(f, mesaId) : (await f.t.query(api.cuentaComensal, { qrId, token }))!;
    return (cu.items as { pedidoPor?: string }[]).map((i) => i.pedidoPor);
  };

  it("un ítem cargado a nombre de alguien guarda su nombre, y reasignar (a todos o a otros) no lo cambia", async () => {
    const { f, c, mesa3, qr3 } = await mesa();
    const token = await comensal(f, qr3);
    await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: "pedidopor-0001-abcdefgh", persona: { nombre: "Ana" }, items: [flan(c)] });
    const otro = await persona(f, mesa3, "Beto");
    const it = await itemId(f, (await f.t.run((ctx) => ctx.db.query("orders").collect())).at(-1)!._id);
    expect(await pedidoPor(f, mesa3)).toEqual(["Ana"]);
    await f.t.mutation(api.asignarComensalConjunto, { qrId: qr3, token, itemId: it, personaIds: [] });
    expect((await cuentaDe(f, mesa3)).porPersona!.sinAsignar).toHaveLength(1);
    expect(await pedidoPor(f, mesa3, qr3, token)).toEqual(["Ana"]);
    await f.t.mutation(api.asignarComensalConjunto, { qrId: qr3, token, itemId: it, personaIds: [otro] });
    expect(await pedidoPor(f, mesa3, qr3, token)).toEqual(["Ana"]);
    await asignar(f, mesa3, it, []);
    expect(await pedidoPor(f, mesa3)).toEqual(["Ana"]);
  });

  it("un ítem sin quien lo pidió no trae pedidoPor", async () => {
    const { f, c, mesa3 } = await mesa();
    await persona(f, mesa3, "Ana");
    await enviar(f, mesa3, [flan(c)]);
    const [i] = (await cuentaDe(f, mesa3)).items as object[];
    expect("pedidoPor" in i).toBe(false);
  });
});
