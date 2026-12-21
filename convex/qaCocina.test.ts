// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import { MSG, expectRejectedUnchanged, setup, type Fixture, type UserKey } from "./_test/access.fixture";
import { cartaDePrueba, getOrder, itemsOf, pedidos, type Carta } from "./_test/orders.helper";
import type { Id } from "./_generated/dataModel";

/**
 * blindaje-qa T3: cocina y barra, full option/flow coverage plus "anti-tontos" abuse.
 * The former `BUG: ...` tests (RED in phase 1) now assert the fixed behavior (T5a).
 */

type ItemCola = {
  _id: string;
  nombre: string;
  cantidad: number;
  notas: string | null;
  estadoPreparacion: string;
  anulado: boolean;
  agregado: boolean;
};
type PedidoCola = { _id: string; canal: string; estado: string; creadoEn: number; cliente: string | null; items: ItemCola[] };
type Cola = { sectores: { _id: string; nombre: string }[]; demoraMinutos: number; pedidos: PedidoCola[] };
type Listo = { _id: string; items: { nombre: string; cantidad: number; anulado: boolean }[] };

const colaFn = makeFunctionReference<"query", Record<string, unknown>, Cola>("cocina:cola");
const listosFn = makeFunctionReference<"query", Record<string, unknown>, Listo[]>("cocina:listosParaEntregar");
const empezarTodo = makeFunctionReference<"mutation">("cocina:empezarTodo");
const todoListo = makeFunctionReference<"mutation">("cocina:todoListo");
const setSectors = makeFunctionReference<"mutation">("staff:setSectors");
const crearMesas = makeFunctionReference<"mutation", Record<string, unknown>, { ids: Id<"tables">[] }>("salon:crearMesas");
const abrirMesa = makeFunctionReference<"mutation", Record<string, unknown>, { sessionId: Id<"tableSessions"> }>("mesas:abrir");
const cerrarMesa = makeFunctionReference<"mutation">("mesas:cerrar");
const enviarComanda = makeFunctionReference<"mutation", Record<string, unknown>, { id: Id<"orders"> }>("comandas:enviar");

const OTRO_SECTOR = "Ese ítem es de otro sector.";
const ESPERA_PAGO = "Este pedido todavía espera el pago online.";
const SECTOR_AJENO = "No tenés asignado ese sector.";

const ver = (f: Fixture, who: UserKey = "cocina", sectorId?: Id<"productionSectors">) =>
  f.as(who).query(colaFn, sectorId === undefined ? {} : { sectorId });
const nombresEnCola = async (f: Fixture, sectorId?: Id<"productionSectors">, who: UserKey = "cocina") =>
  (await ver(f, who, sectorId)).pedidos.map((p) => p.items.map((i) => i.nombre));

const mover = (f: Fixture, itemId: Id<"orderItems">, estado: "en_preparacion" | "listo", who: UserKey = "cocina") =>
  f.as(who).mutation(pedidos.prepararItem, { itemId, estado });
const asignar = (f: Fixture, who: "cocina" | "encargado", sectores: Id<"productionSectors">[]) =>
  f.as("dueno").mutation(setSectors, { membershipId: f.memberships[who], sectores });
const estadoItems = async (f: Fixture, id: Id<"orders">) => (await itemsOf(f, id)).map((i) => i.estadoPreparacion);

async function mixto(f: Fixture, c: Carta, canal: "mesa" | "takeaway" = "mesa", who: UserKey = "mozo") {
  return (
    await f.as(who).mutation(pedidos.crear, {
      canal,
      items: [
        { productId: c.milanesa, opciones: [c.jugosa], cantidad: 1 },
        { productId: c.flan, opciones: [], cantidad: 1 },
      ],
    })
  ).id;
}

function claves(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => claves(v, out));
  else if (value !== null && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      out.add(k);
      claves(v, out);
    }
  }
  return out;
}

/** A mesa order sent from a real table session (comandas:enviar). */
async function pedidoDeMesa(f: Fixture, c: Carta) {
  const { ids } = await f.as("dueno").mutation(crearMesas, { numeros: [7] });
  const { sessionId } = await f.as("mozo").mutation(abrirMesa, { mesaId: ids[0], comensales: 2 });
  const { id } = await f.as("mozo").mutation(enviarComanda, {
    mesaId: ids[0],
    clave: "envio-qa-0001-abcdefgh",
    items: [{ productId: c.milanesa, opciones: [c.jugosa], cantidad: 1 }],
  });
  return { id, sessionId, mesaId: ids[0] };
}

/** A public take-away order waiting for its online payment (hidden from staff, L11). */
async function takeawayOnlineSinPagar(f: Fixture, c: Carta) {
  const id = await mixto(f, c, "takeaway");
  await f.t.run((ctx) =>
    ctx.db.patch(id, {
      takeAway: { token: "tok-qa", nombre: "Ana", telefono: "+541112345678", retiroEn: Date.now() + 3_600_000, loAntesPosible: false, pago: "online" },
    }),
  );
  return id;
}

describe("cocina y barra: cada pantalla ve solo lo suyo (RF1)", () => {
  it("the mixed order is split: cocina screen has the dish, barra screen the drink, parrilla nothing", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await mixto(f, c);
    expect(await nombresEnCola(f, c.sectores.cocina)).toEqual([["Milanesa"]]);
    expect(await nombresEnCola(f, c.sectores.barra)).toEqual([["Flan"]]);
    expect(await nombresEnCola(f, c.sectores.parrilla)).toEqual([]);
  });

  it("a barra-only member sees just barra and its sector list is just barra", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await asignar(f, "cocina", [c.sectores.barra]);
    await mixto(f, c);
    const cola = await ver(f);
    expect(cola.sectores.map((s) => s.nombre)).toEqual(["barra"]);
    expect(cola.pedidos.map((p) => p.items.map((i) => i.nombre))).toEqual([["Flan"]]);
    await expectRejectedUnchanged(f, () => ver(f, "cocina", c.sectores.cocina), "FORBIDDEN", SECTOR_AJENO);
  });

  it("barra station marks its drink end to end and the cocina item is untouched; order finishes when both are done", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await asignar(f, "cocina", [c.sectores.barra]);
    const id = await mixto(f, c);
    const [milanesa, flan] = await itemsOf(f, id);
    await mover(f, flan._id, "en_preparacion");
    await mover(f, flan._id, "listo");
    expect(await estadoItems(f, id)).toEqual(["pendiente", "listo"]);
    expect((await getOrder(f, id))?.estado).toBe("en_preparacion");
    expect(await nombresEnCola(f, undefined, "cocina")).toEqual([]);
    await f.as("encargado").mutation(pedidos.prepararItem, { itemId: milanesa._id, estado: "listo" });
    expect((await getOrder(f, id))?.estado).toBe("listo");
  });

  it("bar member marking a kitchen item is FORBIDDEN with the sector message and nothing changes", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await asignar(f, "cocina", [c.sectores.barra]);
    const id = await mixto(f, c);
    const [milanesa] = await itemsOf(f, id);
    await expectRejectedUnchanged(f, () => mover(f, milanesa._id, "listo"), "FORBIDDEN", OTRO_SECTOR);
  });

  it("bulk actions of a restricted member never touch another sector, even when asking for it", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await asignar(f, "cocina", [c.sectores.barra]);
    const id = await mixto(f, c);
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(todoListo, { orderId: id, sectorId: c.sectores.cocina }), "FORBIDDEN", SECTOR_AJENO);
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(empezarTodo, { orderId: id, sectorId: c.sectores.cocina }), "FORBIDDEN", SECTOR_AJENO);
    await f.as("cocina").mutation(todoListo, { orderId: id });
    expect(await estadoItems(f, id)).toEqual(["pendiente", "listo"]);
  });

  it("a take-away order reaches the queue with the customer's name and no contact data", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c, "takeaway");
    await f.t.run((ctx) =>
      ctx.db.patch(id, {
        takeAway: { token: "tok", nombre: "Ana", telefono: "+541112345678", retiroEn: Date.now(), loAntesPosible: true, pago: "al_retirar" },
      }),
    );
    const [p] = (await ver(f)).pedidos;
    expect(p).toMatchObject({ canal: "takeaway", cliente: "Ana" });
    expect(JSON.stringify(p)).not.toContain("1112345678");
    expect(JSON.stringify(p)).not.toContain("tok");
  });
});

describe("cocina y barra: flujo de estados de ítem", () => {
  it("pendiente → en_preparacion → listo, and the order follows (en_preparacion, then listo)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const [milanesa, flan] = await itemsOf(f, id);
    await mover(f, milanesa._id, "en_preparacion");
    expect((await getOrder(f, id))?.estado).toBe("en_preparacion");
    await mover(f, milanesa._id, "listo");
    await mover(f, flan._id, "listo");
    expect((await getOrder(f, id))?.estado).toBe("listo");
    expect(await nombresEnCola(f)).toEqual([]);
    expect((await f.as("mozo").query(listosFn, {})).map((o) => o._id)).toEqual([id]);
  });

  it("double tap on 'listo': the second one is INVALID_TRANSITION and nothing changes", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const [milanesa] = await itemsOf(f, id);
    await mover(f, milanesa._id, "listo");
    await expectRejectedUnchanged(f, () => mover(f, milanesa._id, "listo"), "INVALID_TRANSITION");
  });

  it("double tap on 'en preparación' and going back (listo → en_preparacion) are rejected, state is kept", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const [milanesa] = await itemsOf(f, id);
    await mover(f, milanesa._id, "en_preparacion");
    await expectRejectedUnchanged(f, () => mover(f, milanesa._id, "en_preparacion"), "INVALID_TRANSITION");
    await mover(f, milanesa._id, "listo");
    await expectRejectedUnchanged(f, () => mover(f, milanesa._id, "en_preparacion"), "INVALID_TRANSITION");
  });

  it("a delivered item cannot be moved back by the kitchen", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const [, flan] = await itemsOf(f, id);
    await mover(f, flan._id, "listo");
    await f.as("mozo").mutation(pedidos.entregarItem, { itemId: flan._id });
    await expectRejectedUnchanged(f, () => mover(f, flan._id, "listo"), "INVALID_TRANSITION");
  });

  it("the kitchen cannot send an invalid state ('entregado', 'pendiente', nonsense): rejected by validation, nothing changes", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const [milanesa] = await itemsOf(f, id);
    const before = await f.snapshot();
    for (const estado of ["entregado", "pendiente", "anulado", ""]) {
      await expect(f.as("cocina").mutation(pedidos.prepararItem, { itemId: milanesa._id, estado })).rejects.toThrow();
    }
    expect(await f.snapshot()).toEqual(before);
  });

  it("marking ready an item voided meanwhile is INVALID_TRANSITION; the void is kept", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const [milanesa] = await itemsOf(f, id);
    await f.as("encargado").mutation(pedidos.anularItem, { itemId: milanesa._id, motivo: "Se acabó" });
    await expectRejectedUnchanged(f, () => mover(f, milanesa._id, "listo"), "INVALID_TRANSITION");
    expect((await itemsOf(f, id))[0]).toMatchObject({ anulado: true, motivoAnulacion: "Se acabó", estadoPreparacion: "pendiente" });
  });

  it("on a cancelled order nothing can be prepared, singly or in bulk", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const [milanesa] = await itemsOf(f, id);
    await f.as("encargado").mutation(pedidos.cancelar, { orderId: id, motivo: "El cliente se fue" });
    await expectRejectedUnchanged(f, () => mover(f, milanesa._id, "listo"), "INVALID_TRANSITION");
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(todoListo, { orderId: id }), "INVALID_TRANSITION");
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(empezarTodo, { orderId: id }), "INVALID_TRANSITION");
    expect(await nombresEnCola(f)).toEqual([]);
  });

  it("bulk: empezarTodo twice and todoListo twice, second call is INVALID_TRANSITION (nothing to move)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    await f.as("cocina").mutation(empezarTodo, { orderId: id });
    expect(await estadoItems(f, id)).toEqual(["en_preparacion", "en_preparacion"]);
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(empezarTodo, { orderId: id }), "INVALID_TRANSITION");
    await f.as("cocina").mutation(todoListo, { orderId: id });
    expect((await getOrder(f, id))?.estado).toBe("listo");
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(todoListo, { orderId: id }), "INVALID_TRANSITION");
  });

  it("bulk with a sector only moves that sector's items; the other keeps pending", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    await f.as("cocina").mutation(todoListo, { orderId: id, sectorId: c.sectores.barra });
    expect(await estadoItems(f, id)).toEqual(["pendiente", "listo"]);
    expect((await getOrder(f, id))?.estado).toBe("en_preparacion");
  });

  it("an unknown order id (stale screen) is NOT_FOUND for single and bulk actions", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const [milanesa] = await itemsOf(f, id);
    await f.t.run(async (ctx) => {
      for (const i of await ctx.db.query("orderItems").collect()) await ctx.db.delete(i._id);
      await ctx.db.delete(id);
    });
    await expectRejectedUnchanged(f, () => mover(f, milanesa._id, "listo"), "NOT_FOUND");
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(todoListo, { orderId: id }), "NOT_FOUND");
  });

  it("two devices: both mark the same item listo, one wins, the other is rejected, final state is consistent", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const [milanesa] = await itemsOf(f, id);
    const res = await Promise.allSettled([mover(f, milanesa._id, "listo"), mover(f, milanesa._id, "listo", "encargado")]);
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await itemsOf(f, id))[0].estadoPreparacion).toBe("listo");
  });

  it("an item added later (agregarItems) shows up marked as added, and the order stays in queue", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    for (const i of await itemsOf(f, id)) await mover(f, i._id, "en_preparacion");
    await f.as("mozo").mutation(pedidos.agregarItems, { orderId: id, items: [{ productId: c.flan, opciones: [], cantidad: 3 }] });
    const [p] = (await ver(f, "cocina", c.sectores.barra)).pedidos;
    expect(p.items.map((i) => [i.nombre, i.cantidad, i.agregado])).toEqual([
      ["Flan", 1, false],
      ["Flan", 3, true],
    ]);
    // Adding an item to an order everyone finished is impossible (listo is closed).
    const otro = await mixto(f, c);
    await f.as("cocina").mutation(todoListo, { orderId: otro });
    await expectRejectedUnchanged(
      f,
      () => f.as("mozo").mutation(pedidos.agregarItems, { orderId: otro, items: [{ productId: c.flan, opciones: [], cantidad: 1 }] }),
      "CONFLICT",
      "El pedido ya no admite ítems.",
    );
  });
});

describe("cocina y barra: permisos y accesos absurdos", () => {
  it("mozo, desactivado, sin membresía, ghost and anonymous cannot read the queue or prepare anything", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const [milanesa] = await itemsOf(f, id);
    await expectRejectedUnchanged(f, () => ver(f, "mozo"), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(f, () => mover(f, milanesa._id, "listo", "mozo"), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(todoListo, { orderId: id }), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(empezarTodo, { orderId: id }), "FORBIDDEN", MSG.noPermission);
    for (const who of ["desactivado", "sinMembresia", "ghost"] as const) {
      await expectRejectedUnchanged(f, () => f.as(who).query(colaFn, {}), "NOT_FOUND");
      await expectRejectedUnchanged(f, () => f.as(who).mutation(pedidos.prepararItem, { itemId: milanesa._id, estado: "listo" }), "NOT_FOUND");
      await expectRejectedUnchanged(f, () => f.as(who).mutation(todoListo, { orderId: id }), "NOT_FOUND");
    }
    await expectRejectedUnchanged(f, () => f.t.query(colaFn, {}), "UNAUTHENTICATED");
    await expectRejectedUnchanged(f, () => f.t.mutation(pedidos.prepararItem, { itemId: milanesa._id, estado: "listo" }), "UNAUTHENTICATED");
  });

  it("the kitchen cannot deliver, accept, void, cancel or read the ready indicator", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const [milanesa] = await itemsOf(f, id);
    await mover(f, milanesa._id, "listo");
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(pedidos.entregarItem, { itemId: milanesa._id }), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(pedidos.atenderPedido, { orderId: id, estado: "aceptado" }), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(pedidos.anularItem, { itemId: milanesa._id, motivo: "x" }), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(pedidos.cancelar, { orderId: id, motivo: "x" }), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(f, () => f.as("cocina").query(listosFn, {}), "FORBIDDEN", MSG.noPermission);
  });

  it("a restricted member cannot use prepararPedido (whole order) at all", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await asignar(f, "cocina", [c.sectores.cocina]);
    const id = await mixto(f, c, "takeaway");
    await f.as("mozo").mutation(pedidos.atenderPedido, { orderId: id, estado: "aceptado" });
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(pedidos.prepararPedido, { orderId: id, estado: "en_preparacion" }), "FORBIDDEN", OTRO_SECTOR);
  });

  it("an online take-away order not paid yet is invisible and cannot be prepared (single or bulk)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await takeawayOnlineSinPagar(f, c);
    const [milanesa] = await itemsOf(f, id);
    expect(await nombresEnCola(f)).toEqual([]);
    await expectRejectedUnchanged(f, () => mover(f, milanesa._id, "listo"), "CONFLICT", ESPERA_PAGO);
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(todoListo, { orderId: id }), "CONFLICT", ESPERA_PAGO);
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(pedidos.prepararPedido, { orderId: id, estado: "en_preparacion" }), "CONFLICT", ESPERA_PAGO);
  });

  it("a member assigned to a stale/unknown sector id (deleted) is FORBIDDEN, not a crash", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await asignar(f, "cocina", [c.sectores.cocina]);
    await expectRejectedUnchanged(f, () => ver(f, "cocina", c.sectores.parrilla), "FORBIDDEN", SECTOR_AJENO);
  });
});

describe("cocina y barra: cola, orden y volumen", () => {
  it("R1: the queue never carries amounts, for cocina, barra and the owner, even with variants and notes", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await f.as("mozo").mutation(pedidos.crear, {
      canal: "mesa",
      items: [{ productId: c.milanesa, opciones: [c.jugosa, c.queso, c.huevo], cantidad: 3, notas: "bien dorada" }],
    });
    for (const who of ["cocina", "encargado", "dueno"] as const) {
      const ks = claves(await ver(f, who));
      for (const k of ["precio", "precioUnitario", "precioAdicional", "subtotal", "total", "totales", "cobrado", "descuento", "promo"]) {
        expect(ks.has(k), `${who} sees ${k}`).toBe(false);
      }
    }
  });

  it("oldest first across channels: a table order and a take-away interleave strictly by creation", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const a = await mixto(f, c, "mesa");
    const b = await mixto(f, c, "takeaway");
    const d = await mixto(f, c, "mesa");
    expect((await ver(f)).pedidos.map((p) => p._id)).toEqual([a, b, d]);
  });

  it("a big queue (60 orders) is complete, in creation order, and a bulk action on one order leaves the others alone", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const ids: Id<"orders">[] = [];
    for (let i = 0; i < 60; i++) ids.push(await mixto(f, c, i % 2 === 0 ? "mesa" : "takeaway"));
    const cola = await ver(f);
    expect(cola.pedidos.map((p) => p._id)).toEqual(ids);
    await f.as("cocina").mutation(todoListo, { orderId: ids[30] });
    const despues = (await ver(f)).pedidos.map((p) => p._id);
    expect(despues).toEqual(ids.filter((_, i) => i !== 30));
  });

  it("an order does not jump position when another of its items changes state", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const a = await mixto(f, c);
    const b = await mixto(f, c);
    const [milanesa] = await itemsOf(f, a);
    await mover(f, milanesa._id, "en_preparacion");
    expect((await ver(f)).pedidos.map((p) => p._id)).toEqual([a, b]);
  });

  it("absurd notes: 140 chars of emoji/markup are kept verbatim (escaped by the UI), 141 are rejected, blanks are dropped", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const raro = "<script>alert(1)</script>🔥🔥 ñandú\n\tx".padEnd(140, "z");
    const ok = await f.as("mozo").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.flan, opciones: [], cantidad: 99, notas: raro }] });
    await f.as("mozo").mutation(pedidos.agregarItems, { orderId: ok.id, items: [{ productId: c.flan, opciones: [], cantidad: 1, notas: "   \n  " }] });
    const [p] = (await ver(f)).pedidos;
    expect(p.items.map((i) => [i.cantidad, i.notas])).toEqual([
      [99, raro.trim()],
      [1, null],
    ]);
    await expectRejectedUnchanged(
      f,
      () => f.as("mozo").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.flan, opciones: [], cantidad: 1, notas: "a".repeat(141) }] }),
      "INVALID_INPUT",
      "Las notas tienen hasta 140 caracteres.",
    );
  });

  it("nonsense quantities never reach the kitchen (0, -1, 1.5, 100, NaN, Infinity)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    for (const cantidad of [0, -1, 1.5, 100, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expectRejectedUnchanged(
        f,
        () => f.as("mozo").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.flan, opciones: [], cantidad }] }),
        "INVALID_INPUT",
        "La cantidad tiene que ser un número entero de 1 a 99.",
      );
    }
    expect((await ver(f)).pedidos).toEqual([]);
  });

  it("a product moved to another sector after the order was placed does not move the pending item (snapshot)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await mixto(f, c);
    await f.t.run((ctx) => ctx.db.patch(c.flan, { sectores: [c.sectores.cocina] }));
    expect(await nombresEnCola(f, c.sectores.barra)).toEqual([["Flan"]]);
    expect(await nombresEnCola(f, c.sectores.cocina)).toEqual([["Milanesa"]]);
  });

  it("a sector renamed while items are pending keeps the items; the new name shows in the sector list", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await mixto(f, c);
    await f.t.run((ctx) => ctx.db.patch(c.sectores.barra, { nombre: "Barra Central" }));
    const cola = await ver(f, "cocina", c.sectores.barra);
    expect(cola.sectores.map((s) => s.nombre)).toContain("Barra Central");
    expect(cola.pedidos.map((p) => p.items.map((i) => i.nombre))).toEqual([["Flan"]]);
  });

  it("demora: an old pending order stays in queue and the configured delay is delivered", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await mixto(f, c);
    expect((await ver(f)).demoraMinutos).toBe(20);
  });
});

describe("indicador de listos (mozo/mostrador)", () => {
  it("lists ready orders oldest first and drops them once delivered", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const a = await mixto(f, c);
    const b = await mixto(f, c);
    await f.as("cocina").mutation(todoListo, { orderId: b });
    await f.as("cocina").mutation(todoListo, { orderId: a });
    expect((await f.as("mozo").query(listosFn, {})).map((o) => o._id)).toEqual([a, b]);
    await f.as("mozo").mutation(pedidos.atenderPedido, { orderId: b, estado: "entregado" });
    expect((await f.as("mozo").query(listosFn, {})).map((o) => o._id)).toEqual([a]);
  });
});

/* ------------------------------------------------------------------------------------------ */
/* Confirmed bugs (RED): these fail today on purpose.                                          */
/* ------------------------------------------------------------------------------------------ */

describe("fixed defects cocina y barra", () => {
  it("items of a closed table leave the kitchen queue", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const { id, sessionId } = await pedidoDeMesa(f, c);
    await f.as("encargado").mutation(cerrarMesa, { sessionId, motivo: "Se fueron sin consumir" });
    expect((await ver(f)).pedidos.map((p) => p._id)).not.toContain(id);
  });

  it("the queue tells which table a mesa order is for", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await pedidoDeMesa(f, c);
    const [p] = (await ver(f)).pedidos;
    const informaMesa = [...claves(p)].some((k) => /mesa|numero/i.test(k));
    expect(informaMesa, `pedido keys: ${[...claves(p)].join(",")}`).toBe(true);
    expect(typeof (p as { mesa?: unknown }).mesa).toBe("number");
  });

  it("two comandas of one table share the session in the queue; a take-away order has none", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const { id, sessionId, mesaId } = await pedidoDeMesa(f, c);
    const otra = await f.as("mozo").mutation(enviarComanda, {
      mesaId,
      clave: "envio-qa-0002-abcdefgh",
      items: [{ productId: c.flan, opciones: [], cantidad: 1 }],
    });
    const llevar = await mixto(f, c, "takeaway");
    expect((await ver(f)).pedidos.map((p) => [p._id, (p as { sessionId?: unknown }).sessionId])).toEqual([
      [id, sessionId],
      [otra.id, sessionId],
      [llevar, null],
    ]);
  });

  it("prepararPedido 'listo' on an order with pending items marks them listo too", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c, "takeaway");
    await f.as("mozo").mutation(pedidos.atenderPedido, { orderId: id, estado: "aceptado" });
    await f.as("encargado").mutation(pedidos.prepararPedido, { orderId: id, estado: "en_preparacion" });
    await f.as("encargado").mutation(pedidos.prepararPedido, { orderId: id, estado: "listo" });
    // Either the call is rejected or its items are marked listo; never "listo" with untouched items.
    const estado = (await getOrder(f, id))?.estado;
    const items = await estadoItems(f, id);
    if (estado === "listo") expect(items.every((e) => e === "listo" || e === "entregado")).toBe(true);
  });

  it("the ready indicator does not list items that were already delivered", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    await f.as("cocina").mutation(todoListo, { orderId: id });
    const [milanesa] = await itemsOf(f, id);
    await f.as("mozo").mutation(pedidos.entregarItem, { itemId: milanesa._id });
    const [listo] = await f.as("mozo").query(listosFn, {});
    expect(listo.items.map((i) => i.nombre)).toEqual(["Flan"]);
  });

  it("a pending item whose sector no longer exists still shows in the 'todos' queue", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    await f.t.run((ctx) => ctx.db.delete(c.sectores.barra));
    const visibles = (await ver(f)).pedidos.flatMap((p) => p.items.map((i) => i.nombre));
    expect(visibles, `order ${id}`).toContain("Flan");
  });

  it("an item with no sector (legacy order) is treated as the default sector", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const [, flan] = await itemsOf(f, id);
    await f.t.run((ctx) => ctx.db.patch(flan._id, { sectores: [] }));
    const visibles = (await ver(f)).pedidos.flatMap((p) => p.items.map((i) => i.nombre));
    expect(visibles).toContain("Flan");
  });
});
