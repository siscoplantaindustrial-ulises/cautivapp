import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { PRECIO_MAX } from "./carta";
import { accessError } from "./errors";
import { calcularPrecio, nombreMedia, precioMedia } from "./precio";
import { componerConDescuento } from "./promos";
import { largoVisible } from "./texto";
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
  /** Half a portion, only for dishes that allow it. */
  media: v.optional(v.boolean()),
});
export type ItemInput = typeof itemInput.type;

export const NOTAS_MAX = 140;
/** blindaje-qa C4: lines per order (a cart of hundreds of lines is never a real order). */
export const LINEAS_MAX = 50;

/** Ítem comodín: length of its free text, which is what the bill and the receipt show. */
export const COMODIN_DESCRIPCION_MAX = 60;

export const PEDIDO_MSG = {
  sinItems: "El pedido tiene que tener al menos un ítem.",
  cantidad: "La cantidad tiene que ser un número entero de 1 a 99.",
  lineas: `El pedido puede tener hasta ${LINEAS_MAX} ítems. Dividilo en dos pedidos.`,
  notas: `Las notas tienen hasta ${NOTAS_MAX} caracteres.`,
  noDisponible: (nombre: string) => `"${nombre}" no está disponible.`,
  agotado: (nombre: string) => `"${nombre}" está agotado.`,
  sinMedia: (nombre: string) => `"${nombre}" no se puede pedir en media porción.`,
  incompleto: (nombre: string) => `Faltan elegir variantes de "${nombre}".`,
  comodinDescripcion: `Indicá qué se cobra, en hasta ${COMODIN_DESCRIPCION_MAX} caracteres.`,
  comodinMonto: "El importe tiene que ser mayor que cero.",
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
  if (largoVisible(notas) > NOTAS_MAX) throw accessError("INVALID_INPUT", PEDIDO_MSG.notas);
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
  if (product === null || product.eliminada === true) throw accessError("NOT_FOUND");
  const category = await ctx.db.get(product.categoryId);
  if (!product.activo || category === null || !category.activa) {
    throw accessError("CONFLICT", PEDIDO_MSG.noDisponible(product.nombre));
  }
  if (!estaDisponible(product, now)) throw accessError("CONFLICT", PEDIDO_MSG.agotado(product.nombre));

  const media = input.media === true;
  if (media && product.mediaPorcion !== true) throw accessError("CONFLICT", PEDIDO_MSG.sinMedia(product.nombre));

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
    nombre: media ? nombreMedia(product.nombre) : product.nombre,
    descripcion: product.descripcion,
    variantes,
    precioUnitario: media ? precioMedia(total) : total,
    ...(media ? { media: true } : {}),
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
  if (inputs.length > LINEAS_MAX) throw accessError("INVALID_INPUT", PEDIDO_MSG.lineas);
  const items: NuevoItem[] = [];
  for (const input of inputs) items.push(await armarItem(ctx, input, now));
  return items;
}

/**
 * Ítem comodín: a charge that is not on the carta (e.g. "Préstamo del asador"). It is the only item whose
 * name and price are typed by staff. It has no product and no sector and is born `entregado`, so it only
 * reaches the bill, never the kitchen, and no promo applies to it.
 */
export function armarComodin(input: { descripcion: string; monto: number }): NuevoItem {
  const nombre = input.descripcion.trim().replace(/\s+/g, " ");
  if (nombre === "" || largoVisible(nombre) > COMODIN_DESCRIPCION_MAX) throw accessError("INVALID_INPUT", PEDIDO_MSG.comodinDescripcion);
  if (!Number.isSafeInteger(input.monto) || input.monto <= 0 || input.monto > PRECIO_MAX) throw accessError("INVALID_INPUT", PEDIDO_MSG.comodinMonto);
  return {
    nombre,
    variantes: [],
    precioUnitario: input.monto,
    cantidad: 1,
    sectores: [],
    estadoPreparacion: "entregado",
    anulado: false,
  };
}

export async function itemsDelPedido(ctx: { db: DatabaseReader }, orderId: Id<"orders">) {
  return ctx.db
    .query("orderItems")
    .withIndex("by_order", (q) => q.eq("orderId", orderId))
    .collect();
}

/**
 * §8: order transitions. Forward one step; `cancelado` only through `orders:cancelar`.
 * "Cada canal puede saltar estados": the extra jumps per canal live here (vianda:
 * aceptado → listo). Permissions are declared by the mutations in `orders.ts`.
 */
export type EstadoPedido = Doc<"orders">["estado"];
export type Canal = Doc<"orders">["canal"];
export type EstadoItem = Doc<"orderItems">["estadoPreparacion"];

const SIGUIENTE: Partial<Record<EstadoPedido, EstadoPedido>> = {
  pendiente: "aceptado",
  aceptado: "en_preparacion",
  en_preparacion: "listo",
  listo: "entregado",
};

const SALTOS: Record<Canal, readonly [EstadoPedido, EstadoPedido][]> = {
  mesa: [],
  takeaway: [],
  vianda: [["aceptado", "listo"]],
};


export function transicionValida(canal: Canal, desde: EstadoPedido, hacia: EstadoPedido): boolean {
  return SIGUIENTE[desde] === hacia || SALTOS[canal].some(([a, b]) => a === desde && b === hacia);
}

/** §8: item `pendiente` → `en_preparacion` → `listo` → `entregado`; `anulado` is separate. */
const SIGUIENTE_ITEM: Partial<Record<EstadoItem, EstadoItem>> = {
  pendiente: "en_preparacion",
  en_preparacion: "listo",
  listo: "entregado",
};


/** usabilidad-personal S4: the kitchen may also take an item straight from pendiente to listo. */
export const transicionItemValida = (desde: EstadoItem, hacia: EstadoItem) =>
  SIGUIENTE_ITEM[desde] === hacia || (desde === "pendiente" && hacia === "listo");

/**
 * cocina-y-barra R3/RF2 + L3: where the order stands after its items moved. Only forward
 * and only before `listo`: once one live item is being prepared the order is
 * `en_preparacion` (from `pendiente` or `aceptado`), and when every live item is `listo`
 * or `entregado` it is `listo`. Voided items do not count; with no live item nothing moves.
 * comandas-mozo L5: a mesa order whose live items were all delivered is `entregado` (the
 * waiter delivers item by item). Take away and vianda orders are not: their delivery
 * also charges them, so it stays an order-level action.
 * promo-libre: the libre item (rol `cobro`) is born `entregado` and has nothing to prepare, so it does not count while the
 * order has other live items; an order of only libre items follows it (`entregado`).
 */
export function estadoPorItems(
  actual: EstadoPedido,
  items: readonly Pick<Doc<"orderItems">, "estadoPreparacion" | "anulado" | "libre">[],
  canal: Doc<"orders">["canal"],
): EstadoPedido {
  const todos = items.filter((i) => !i.anulado);
  const cocina = todos.filter((i) => i.libre?.rol !== "cobro");
  const vivos = cocina.length > 0 ? cocina : todos;
  if (vivos.length === 0) return actual;
  const entregados = vivos.every((i) => i.estadoPreparacion === "entregado");
  if (canal === "mesa" && entregados && (actual === "listo" || ADMITE_ITEMS.includes(actual))) return "entregado";
  if (!ADMITE_ITEMS.includes(actual)) return actual;
  if (vivos.every((i) => i.estadoPreparacion === "listo" || i.estadoPreparacion === "entregado")) return "listo";
  if (actual !== "en_preparacion" && vivos.some((i) => i.estadoPreparacion !== "pendiente")) return "en_preparacion";
  return actual;
}

/** RF2: only a mesa order that is not yet listo, entregado or cancelado takes new items. */
export const ADMITE_ITEMS: readonly EstadoPedido[] = ["pendiente", "aceptado", "en_preparacion"];
export const AGREGAR_MSG = {
  soloMesa: "Solo los pedidos de mesa admiten ítems nuevos.",
  cerrado: "El pedido ya no admite ítems.",
} as const;

export const subtotal = (item: Pick<Doc<"orderItems">, "precioUnitario" | "cantidad">) =>
  item.precioUnitario * item.cantidad;

/**
 * promos S4 (ADR-013): what the promo stored on the item takes off its list subtotal (0 without promo). The price
 * with promo is the base every staff discount applies over: `componerConDescuento` caps it at the subtotal.
 */
export const descuentoPromo = (item: Pick<Doc<"orderItems">, "precioUnitario" | "cantidad" | "promo">) =>
  componerConDescuento(item, item.promo?.descuentoTotal ?? 0, null).descuentoPromo;

/** promos S4: the subtotal of the item after its promo (the base of the staff discounts). */
export const subtotalConPromo = (item: Pick<Doc<"orderItems">, "precioUnitario" | "cantidad" | "promo">) =>
  subtotal(item) - descuentoPromo(item);
