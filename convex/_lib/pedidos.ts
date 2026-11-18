import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { accessError } from "./errors";
import { calcularPrecio } from "./precio";
import { estaDisponible } from "./tiempo";

/**
 * Building order items (pedidos-core RF1, RF2). R1: the client sends only products,
 * variants, quantities and notes; the validator is strict, so a price or total in the
 * payload is rejected before the handler runs. Prices come from the carta, computed
 * with the shared `calcularPrecio` (carta-publica R3).
 */
export const itemInput = v.object({
  productId: v.id("products"),
  opciones: v.array(v.id("modifierOptions")),
  cantidad: v.number(),
  notas: v.optional(v.string()),
});
export type ItemInput = typeof itemInput.type;

export const NOTAS_MAX = 140;

export const PEDIDO_MSG = {
  sinItems: "El pedido tiene que tener al menos un ítem.",
  cantidad: "La cantidad tiene que ser un número entero de 1 a 99.",
  notas: `Las notas tienen hasta ${NOTAS_MAX} caracteres.`,
  noDisponible: (nombre: string) => `"${nombre}" no está disponible.`,
  agotado: (nombre: string) => `"${nombre}" está agotado.`,
  incompleto: (nombre: string) => `Faltan elegir variantes de "${nombre}".`,
} as const;

export type NuevoItem = Omit<Doc<"orderItems">, "_id" | "_creationTime" | "orderId">;

function validCantidad(cantidad: number): number {
  if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 99) {
    throw accessError("INVALID_INPUT", PEDIDO_MSG.cantidad);
  }
  return cantidad;
}

function validNotas(raw: string | undefined): string | undefined {
  const notas = raw?.trim();
  if (notas === undefined || notas === "") return undefined;
  if (notas.length > NOTAS_MAX) throw accessError("INVALID_INPUT", PEDIDO_MSG.notas);
  return notas;
}

/**
 * One item, validated against the carta as it is now (S15, S16, S19): an inactive
 * product or category, or a sold-out product, fails naming the product.
 */
export async function armarItem(ctx: { db: DatabaseReader }, input: ItemInput, now: number): Promise<NuevoItem> {
  const cantidad = validCantidad(input.cantidad);
  const notas = validNotas(input.notas);
  const product = await ctx.db.get(input.productId);
  if (product === null) throw accessError("NOT_FOUND");
  const category = await ctx.db.get(product.categoryId);
  if (!product.activo || category === null || !category.activa) {
    throw accessError("CONFLICT", PEDIDO_MSG.noDisponible(product.nombre));
  }
  if (!estaDisponible(product, now)) throw accessError("CONFLICT", PEDIDO_MSG.agotado(product.nombre));

  const groups = await ctx.db
    .query("modifierGroups")
    .withIndex("by_product", (q) => q.eq("productId", product._id))
    .collect();
  const grupos = await Promise.all(
    groups.map(async (group) => ({
      group,
      opciones: await ctx.db
        .query("modifierOptions")
        .withIndex("by_group", (q) => q.eq("groupId", group._id))
        .collect(),
    })),
  );
  const { total, completa } = calcularPrecio(
    product.precio,
    grupos.map(({ group, opciones }) => ({
      _id: group._id,
      obligatorio: group.obligatorio,
      minimo: group.minimo,
      maximo: group.maximo,
      opciones: opciones.map((o) => ({ _id: o._id, precioAdicional: o.precioAdicional, activa: o.activa })),
    })),
    input.opciones,
  );
  if (!completa) throw accessError("INVALID_INPUT", PEDIDO_MSG.incompleto(product.nombre));

  const elegidas = new Set<string>(input.opciones);
  const variantes = grupos.flatMap(({ group, opciones }) =>
    opciones
      .filter((o) => elegidas.has(o._id))
      .map((o) => ({
        grupoId: group._id,
        grupo: group.nombre,
        opcionId: o._id,
        opcion: o.nombre,
        precioAdicional: o.precioAdicional,
      })),
  );
  // Keep the order the client chose within the snapshot.
  const posicion = new Map(input.opciones.map((id, i) => [id as string, i]));
  variantes.sort((a, b) => (posicion.get(a.opcionId) ?? 0) - (posicion.get(b.opcionId) ?? 0));

  return {
    productId: product._id,
    nombre: product.nombre,
    descripcion: product.descripcion,
    variantes,
    precioUnitario: total,
    cantidad,
    notas,
    sectores: product.sectores,
    estadoPreparacion: "pendiente",
    anulado: false,
  };
}

/** Every item is validated before anything is written: one bad item fails the order. */
export async function armarItems(ctx: { db: DatabaseReader }, inputs: readonly ItemInput[], now: number) {
  if (inputs.length === 0) throw accessError("INVALID_INPUT", PEDIDO_MSG.sinItems);
  const items: NuevoItem[] = [];
  for (const input of inputs) items.push(await armarItem(ctx, input, now));
  return items;
}

export async function itemsDelPedido(ctx: { db: DatabaseReader }, orderId: Id<"orders">) {
  return ctx.db
    .query("orderItems")
    .withIndex("by_order", (q) => q.eq("orderId", orderId))
    .collect();
}
