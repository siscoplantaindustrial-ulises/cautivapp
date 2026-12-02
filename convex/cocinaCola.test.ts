// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import { MSG, expectRejectedUnchanged, setup, type Fixture, type UserKey } from "./_test/access.fixture";
import { cartaDePrueba, itemsOf, pedidos, type Carta } from "./_test/orders.helper";
import type { Id } from "./_generated/dataModel";

/** cocina-y-barra T3: the kitchen queue and the ready-orders indicator (S2, S6, S7, S9, S10, S12, S16). */

type ItemCola = {
  _id: string;
  nombre: string;
  cantidad: number;
  variantes: { grupo: string; opcion: string }[];
  notas: string | null;
  estadoPreparacion: string;
  anulado: boolean;
  motivoAnulacion: string | null;
  agregado: boolean;
  creadoEn: number;
};
type PedidoCola = { _id: string; canal: string; estado: string; creadoEn: number; items: ItemCola[] };
type Cola = { sectores: { _id: string; nombre: string }[]; demoraMinutos: number; pedidos: PedidoCola[] };

const cola = makeFunctionReference<"query", Record<string, unknown>, Cola>("cocina:cola");
const listos = makeFunctionReference<"query", Record<string, unknown>, Record<string, unknown>[]>("cocina:listosParaEntregar");
const setSectors = makeFunctionReference<"mutation">("staff:setSectors");

const verCola = (f: Fixture, sectorId?: Id<"productionSectors">, who: UserKey = "cocina") =>
  f.as(who).query(cola, sectorId === undefined ? {} : { sectorId });

async function mixto(f: Fixture, c: Carta, canal = "mesa") {
  return (
    await f.as("mozo").mutation(pedidos.crear, {
      canal,
      items: [
        { productId: c.milanesa, opciones: [c.jugosa, c.queso], cantidad: 2, notas: "sin sal" },
        { productId: c.flan, opciones: [], cantidad: 1 },
      ],
    })
  ).id;
}

const preparar = async (f: Fixture, itemId: Id<"orderItems">) => {
  await f.as("cocina").mutation(pedidos.prepararItem, { itemId, estado: "en_preparacion" });
  await f.as("cocina").mutation(pedidos.prepararItem, { itemId, estado: "listo" });
};

const MONTOS = ["precio", "precioUnitario", "precioAdicional", "subtotal", "total", "totales", "consumo", "saldo", "cobrado"];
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

describe("S7/S16: cada sector ve solo sus ítems", () => {
  it("a mixed order appears split by sector, with time, items, quantities, variants, notes and destination", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const cocina = await verCola(f, c.sectores.cocina);
    expect(cocina.pedidos).toHaveLength(1);
    expect(cocina.pedidos[0]).toMatchObject({ _id: id, canal: "mesa", estado: "pendiente" });
    expect(typeof cocina.pedidos[0].creadoEn).toBe("number");
    expect(cocina.pedidos[0].items).toEqual([
      expect.objectContaining({
        nombre: "Milanesa",
        cantidad: 2,
        variantes: [
          { grupo: "Punto", opcion: "Jugosa" },
          { grupo: "Extras", opcion: "Queso" },
        ],
        notas: "sin sal",
        estadoPreparacion: "pendiente",
        anulado: false,
        motivoAnulacion: null,
        agregado: false,
      }),
    ]);
    const barra = await verCola(f, c.sectores.barra);
    expect(barra.pedidos[0].items.map((i) => i.nombre)).toEqual(["Flan"]);
    expect((await verCola(f, c.sectores.parrilla)).pedidos).toEqual([]);
  });

  it("without a sector, an unrestricted member sees every sector; the sector list is every sector", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await mixto(f, c);
    const todo = await verCola(f);
    expect(todo.pedidos[0].items.map((i) => i.nombre)).toEqual(["Milanesa", "Flan"]);
    expect(todo.sectores.map((s) => s.nombre).sort()).toEqual(["barra", "cocina", "parrilla"]);
  });

  it("S14: a member restricted to cocina sees only cocina and cannot ask for barra (FORBIDDEN)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await f.as("dueno").mutation(setSectors, { membershipId: f.memberships.cocina, sectores: [c.sectores.cocina] });
    await mixto(f, c);
    const propia = await verCola(f);
    expect(propia.sectores.map((s) => s.nombre)).toEqual(["cocina"]);
    expect(propia.pedidos[0].items.map((i) => i.nombre)).toEqual(["Milanesa"]);
    await expectRejectedUnchanged(f, () => verCola(f, c.sectores.barra), "FORBIDDEN", "No tenés asignado ese sector.");
  });

  it("orders are oldest first", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const a = await mixto(f, c);
    const b = await mixto(f, c, "takeaway");
    expect((await verCola(f, c.sectores.cocina)).pedidos.map((p) => [p._id, p.canal])).toEqual([
      [a, "mesa"],
      [b, "takeaway"],
    ]);
  });
});

describe("S2: qué pedidos están en la cola", () => {
  it("pendiente, aceptado and en_preparacion orders are in; listo, entregado and cancelado are out", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const pendiente = await mixto(f, c);
    const aceptado = await mixto(f, c);
    await f.as("mozo").mutation(pedidos.atenderPedido, { orderId: aceptado, estado: "aceptado" });
    const cancelado = await mixto(f, c);
    await f.as("encargado").mutation(pedidos.cancelar, { orderId: cancelado, motivo: "Se fueron" });
    const listo = await mixto(f, c);
    for (const item of await itemsOf(f, listo)) await preparar(f, item._id);
    const entregado = await mixto(f, c);
    for (const item of await itemsOf(f, entregado)) await preparar(f, item._id);
    await f.as("mozo").mutation(pedidos.atenderPedido, { orderId: entregado, estado: "entregado" });
    expect((await verCola(f)).pedidos.map((p) => p._id)).toEqual([pendiente, aceptado]);
  });

  it("an order leaves a sector's queue when that sector's live items are done, and stays in the other", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const [milanesa] = await itemsOf(f, id);
    await preparar(f, milanesa._id);
    expect((await verCola(f, c.sectores.cocina)).pedidos).toEqual([]);
    const barra = await verCola(f, c.sectores.barra);
    expect(barra.pedidos.map((p) => [p._id, p.estado])).toEqual([[id, "en_preparacion"]]);
  });
});

describe("S9/S16: anulaciones y cambios con marca visible", () => {
  it("a voided item is shown voided with its motivo; an added item is marked as added", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    await f.as("mozo").mutation(pedidos.agregarItems, { orderId: id, items: [{ productId: c.milanesa, opciones: [c.cocida], cantidad: 1 }] });
    const [primera] = await itemsOf(f, id);
    await f.as("encargado").mutation(pedidos.anularItem, { itemId: primera._id, motivo: "Se equivocó de plato" });
    const items = (await verCola(f, c.sectores.cocina)).pedidos[0].items;
    expect(items.map((i) => [i.nombre, i.anulado, i.motivoAnulacion, i.agregado])).toEqual([
      ["Milanesa", true, "Se equivocó de plato", false],
      ["Milanesa", false, null, true],
    ]);
    expect(items[1].creadoEn).toBeGreaterThanOrEqual(items[0].creadoEn);
  });

  it("an order whose only item for a sector is voided is not in that sector's queue", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const [, flan] = await itemsOf(f, id);
    await f.as("encargado").mutation(pedidos.anularItem, { itemId: flan._id, motivo: "No queda" });
    expect((await verCola(f, c.sectores.barra)).pedidos).toEqual([]);
  });
});

describe("S10: la cocina nunca ve importes", () => {
  it("the queue response has no amount field, even for who may see amounts elsewhere", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await mixto(f, c);
    for (const who of ["cocina", "encargado", "dueno"] as const) {
      const keys = claves(await verCola(f, undefined, who));
      for (const k of MONTOS) expect(keys.has(k), `${who}: ${k}`).toBe(false);
    }
  });
});

describe("S12: demora configurable", () => {
  it("is 20 minutes by default and follows configuracion.demoraMinutos", async () => {
    const f = await setup();
    expect((await verCola(f)).demoraMinutos).toBe(20);
    await f.t.run((ctx) =>
      ctx.db.insert("configuracion", { zonaHoraria: "UTC", moneda: "ARS", redondeoCentavos: 1000, cierreDia: "04:00", demoraMinutos: 35 }),
    );
    expect((await verCola(f)).demoraMinutos).toBe(35);
  });
});

describe("permisos", () => {
  it("the queue needs orders.prepare (mozo → FORBIDDEN)", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => verCola(f, undefined, "mozo"), "FORBIDDEN", MSG.noPermission);
  });
});

describe("S6: listos pendientes de entrega", () => {
  it("lists listo orders, oldest first, without amounts; delivered ones leave", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const abierto = await mixto(f, c);
    const uno = await mixto(f, c, "takeaway");
    const dos = await mixto(f, c);
    for (const id of [uno, dos]) for (const item of await itemsOf(f, id)) await preparar(f, item._id);
    let lista = await f.as("mozo").query(listos, {});
    expect(lista.map((p) => [p._id, p.canal])).toEqual([
      [uno, "takeaway"],
      [dos, "mesa"],
    ]);
    expect(lista[0]).toMatchObject({ items: [{ nombre: "Milanesa", cantidad: 2, anulado: false }, { nombre: "Flan", cantidad: 1, anulado: false }] });
    const keys = claves(lista);
    for (const k of MONTOS) expect(keys.has(k), k).toBe(false);
    await f.as("mozo").mutation(pedidos.atenderPedido, { orderId: uno, estado: "entregado" });
    lista = await f.as("encargado").query(listos, {});
    expect(lista.map((p) => p._id)).toEqual([dos]);
    expect(lista.map((p) => p._id)).not.toContain(abierto);
  });

  it("needs orders.create (cocina → FORBIDDEN, nothing changes)", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => f.as("cocina").query(listos, {}), "FORBIDDEN", MSG.noPermission);
  });
});
