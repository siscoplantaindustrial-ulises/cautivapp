import type { Doc, Id, TableNames } from "../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import { accessError } from "./errors";

/** Validation and shared steps of carta-admin (S8, S12, S14). */

/** Closed set of product tags (S3). */
export const ETIQUETAS = ["sin TACC", "vegetariano", "clásico de la casa"] as const;
export type Etiqueta = (typeof ETIQUETAS)[number];

export const MENSAJES_CARTA = {
  productoEnPromo: (promo: string) => `Este producto está en la promo "${promo}". Sacalo de la promo o eliminá la promo antes de borrarlo.`,
  categoriaEnPromo: (promo: string) => `Esta categoría está en la promo "${promo}". Sacala de la promo o eliminá la promo antes de borrarla.`,
} as const;

const NOMBRE_MAX = 100;
const DESCRIPCION_MAX = 1000;
const MODELO_MAX = 200;
/** Sanity cap, in cents ($100.000.000): keeps every price calculation exact. */
export const PRECIO_MAX = 10_000_000_000;

/** S12: required, trimmed. */
export function validNombre(raw: string): string {
  const nombre = raw.trim();
  if (nombre === "" || nombre.length > NOMBRE_MAX) throw accessError("INVALID_INPUT");
  return nombre;
}

/** Trimmed; an empty text means "no description" (undefined). */
export function validDescripcion(raw: string): string | undefined {
  const text = raw.trim();
  if (text.length > DESCRIPCION_MAX) throw accessError("INVALID_INPUT");
  return text === "" ? undefined : text;
}

export function validModelo3d(raw: string): string | undefined {
  const text = raw.trim();
  if (text.length > MODELO_MAX) throw accessError("INVALID_INPUT");
  return text === "" ? undefined : text;
}

/** S8/R1: integer cents, greater than zero. */
export function validPrecio(value: number): number {
  if (!Number.isSafeInteger(value) || value <= 0 || value > PRECIO_MAX) throw accessError("INVALID_INPUT");
  return value;
}

/** Carta dish price (R1): integer cents, zero or more (a dish can be free). */
export function validPrecioProducto(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0 || value > PRECIO_MAX) throw accessError("INVALID_INPUT");
  return value;
}

/** S12: integer cents, zero or more. */
export function validPrecioAdicional(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0 || value > PRECIO_MAX) throw accessError("INVALID_INPUT");
  return value;
}

/** S3: only the closed set; duplicates collapse, keeping the first occurrence's order. */
export function validEtiquetas(values: readonly string[]): Etiqueta[] {
  const out: Etiqueta[] = [];
  for (const value of values) {
    if (!(ETIQUETAS as readonly string[]).includes(value)) throw accessError("INVALID_INPUT");
    if (!out.includes(value as Etiqueta)) out.push(value as Etiqueta);
  }
  return out;
}

/** S12: integers, 0 ≤ mínimo ≤ máximo, máximo ≥ 1. */
export function validMinMax(minimo: number, maximo: number): void {
  if (
    !Number.isSafeInteger(minimo) ||
    !Number.isSafeInteger(maximo) ||
    minimo < 0 ||
    maximo < 1 ||
    minimo > maximo
  ) {
    throw accessError("INVALID_INPUT");
  }
}

/** S11: a new product must say where it is prepared. */
export const SECTOR_OBLIGATORIO_MSG = "Elegí en qué sector se prepara el plato.";

/** S11: at least one sector (the panel and `products.crear` both require it). */
export function assertConSector(ids: readonly unknown[]): void {
  if (ids.length === 0) throw accessError("INVALID_INPUT", SECTOR_OBLIGATORIO_MSG);
}

/** S3: every sector must exist; duplicates collapse. */
export async function validSectores(
  ctx: { db: DatabaseReader },
  ids: readonly Id<"productionSectors">[],
): Promise<Id<"productionSectors">[]> {
  const out: Id<"productionSectors">[] = [];
  for (const id of ids) {
    if ((await ctx.db.get(id)) === null) throw accessError("INVALID_INPUT");
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/** The document, or NOT_FOUND (an id that does not exist anymore, or a soft-deleted product/category: eliminar-entidades S5). */
export async function getOrNotFound<T extends TableNames>(
  ctx: { db: DatabaseReader },
  id: Id<T>,
): Promise<Doc<T>> {
  const doc = await ctx.db.get(id);
  if (doc === null || (doc as { eliminada?: boolean }).eliminada === true) throw accessError("NOT_FOUND");
  return doc;
}

/** S14: an update carrying a version that is not the stored one overwrites someone else's edit. */
export const sobrescribio = (doc: { version: number }, versionVista: number): boolean =>
  doc.version !== versionVista;

/**
 * S2: `ids` must be exactly the current ids (no missing, no extra, no duplicate).
 * Writes `orden` 1..n in the given order, only where it changes.
 */
export async function aplicarOrden<T extends "categories" | "products">(
  ctx: { db: DatabaseWriter },
  current: readonly Doc<T>[],
  ids: readonly Id<T>[],
): Promise<void> {
  const known = new Set<string>(current.map((d) => d._id));
  if (ids.length !== current.length || new Set(ids).size !== ids.length || !ids.every((id) => known.has(id))) {
    throw accessError("INVALID_INPUT");
  }
  const byId = new Map<string, Doc<T>>(current.map((d) => [d._id, d]));
  for (const [i, id] of ids.entries()) {
    if (byId.get(id)!.orden !== i + 1) await ctx.db.patch(id, { orden: i + 1 } as unknown as Partial<Doc<T>>);
  }
}

/** eliminar-entidades S5: keeps only the rows that are not soft-deleted. */
export const vivas = <T extends { eliminada?: boolean }>(rows: readonly T[]): T[] => rows.filter((r) => r.eliminada !== true);

/** Next `orden` at the end of a category's products. */
export async function ordenAlFinalDeCategoria(ctx: { db: DatabaseReader }, categoryId: Id<"categories">) {
  const last = await ctx.db
    .query("products")
    .withIndex("by_category_orden", (q) => q.eq("categoryId", categoryId))
    .order("desc")
    .first();
  return (last?.orden ?? 0) + 1;
}

/** The first promo not deleted (any state) that `pick` says uses the product or category, or `null`. */
async function promoQueUsa(ctx: { db: DatabaseReader }, pick: (p: Doc<"promos">) => readonly string[] | undefined, id: string) {
  const promos = await ctx.db.query("promos").collect();
  return promos.find((p) => p.eliminada !== true && (pick(p) ?? []).includes(id)) ?? null;
}

/** Deleting a product a live promo covers would leave a ghost reference: block it with a clear message. */
export async function assertProductoSinPromo(ctx: { db: DatabaseReader }, productId: Id<"products">): Promise<void> {
  const promo = await promoQueUsa(ctx, (p) => p.productIds, productId);
  if (promo !== null) throw accessError("CONFLICT", MENSAJES_CARTA.productoEnPromo(promo.nombre));
}

/** Same for a category covered by a live promo. */
export async function assertCategoriaSinPromo(ctx: { db: DatabaseReader }, categoryId: Id<"categories">): Promise<void> {
  const promo = await promoQueUsa(ctx, (p) => p.categoryIds, categoryId);
  if (promo !== null) throw accessError("CONFLICT", MENSAJES_CARTA.categoriaEnPromo(promo.nombre));
}
