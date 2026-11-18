import { makeFunctionReference } from "convex/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { Fixture } from "./access.fixture";
import { carta, categoria, producto, sectorIds } from "./carta.helper";

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);

/** Public API of pedidos-core, by name (the generated `api` is regenerated separately). */
export const pedidos = {
  crear: mut<{ id: Id<"orders"> }>("orders:crear"),
  agregarItems: mut("orders:agregarItems"),
  cambiarEstado: mut("orders:cambiarEstado"),
  cambiarEstadoItem: mut("orders:cambiarEstadoItem"),
  anularItem: mut("orders:anularItem"),
  cancelar: mut("orders:cancelar"),
  obtener: qry<Record<string, unknown> & { items: Record<string, unknown>[] }>("orders:obtener"),
  totales: qry<{ consumo: number; descuentos: number; total: number; cobrado: number; devuelto: number; saldo: number }>(
    "orders:totales",
  ),
};

export type Carta = Awaited<ReturnType<typeof cartaDePrueba>>;

/**
 * A small carta: Milanesa ($ 8.500) with "Punto" (obligatorio, 1) and "Extras" (0–2:
 * queso + $ 500, huevo + $ 300); Flan ($ 3.000, barra); Agua ($ 1.500).
 */
export async function cartaDePrueba(f: Fixture) {
  const sectores = await sectorIds(f);
  const cat = await categoria(f);
  const dueno = f.as("dueno");
  const milanesa = await producto(f, cat, {
    nombre: "Milanesa",
    descripcion: "Con papas fritas",
    precio: 850000,
    sectores: [sectores.cocina],
  });
  const punto = (
    await dueno.mutation(carta.modifiers.crearGrupo, { productId: milanesa, nombre: "Punto", obligatorio: true, minimo: 1, maximo: 1 })
  ).id;
  const extras = (
    await dueno.mutation(carta.modifiers.crearGrupo, { productId: milanesa, nombre: "Extras", obligatorio: false, minimo: 0, maximo: 2 })
  ).id;
  const opcion = async (groupId: Id<"modifierGroups">, nombre: string, precioAdicional: number) =>
    (await dueno.mutation(carta.modifiers.crearOpcion, { groupId, nombre, precioAdicional })).id;
  const jugosa = await opcion(punto, "Jugosa", 0);
  const cocida = await opcion(punto, "Cocida", 0);
  const queso = await opcion(extras, "Queso", 50000);
  const huevo = await opcion(extras, "Huevo", 30000);
  const flan = await producto(f, cat, { nombre: "Flan", precio: 300000, sectores: [sectores.barra] });
  const agua = await producto(f, cat, { nombre: "Agua", precio: 150000, sectores: [] });
  return { cat, sectores, milanesa, punto, extras, jugosa, cocida, queso, huevo, flan, agua };
}

export const ordersOf = (f: Fixture) =>
  f.t.run(async (ctx) => ({
    orders: await ctx.db.query("orders").collect(),
    orderItems: await ctx.db.query("orderItems").collect(),
  }));

export const getOrder = (f: Fixture, id: Id<"orders">) => f.t.run((ctx) => ctx.db.get(id));
export const itemsOf = (f: Fixture, id: Id<"orders">): Promise<Doc<"orderItems">[]> =>
  f.t.run((ctx) =>
    ctx.db
      .query("orderItems")
      .withIndex("by_order", (q) => q.eq("orderId", id))
      .collect(),
  );
