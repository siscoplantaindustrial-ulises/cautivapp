import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { audit } from "./_lib/audit";
import { getConfiguracion } from "./_lib/configuracion";
import { accessError } from "./_lib/errors";
import {
  MENSAJES_PROMO,
  avisosPromo,
  transicionPermitida,
  validarPromo,
  vistaPrevia,
  type EntradaPromo,
  type EstadoPromo,
  type ProductoPromo,
} from "./_lib/promos";
import { productosConDosPorUno } from "./_lib/promosPedido";
import { wallToUtc } from "./_lib/tiempo";
import { authMutation, authQuery, internalRecordMutation } from "./_lib/wrappers";

/**
 * promos, panel side (docs/features/promos.md S1 S11, ADR-013). Everything needs `promos.manage`, except `dosPorUnoActivos`
 * (the waiter's comanda hint, `orders.create`).
 * The engine lives in `_lib/promos.ts`; T2 applies promos to orders. Every create, edit and state change
 * writes an audit row (`promos.*` in `_lib/auditCatalog.ts`), in the same transaction. A promo is created `activa`
 * (L10/L11a: saving activates). Deleting is a soft delete (`eliminada`, S14/L11b): the row stays for the snapshots and the
 * usage counts of the items that hold it, but every list, the engine and Hoy ignore it and nothing can change it.
 */

const tipoV = v.union(v.literal("porcentaje"), v.literal("monto"), v.literal("dosPorUno"), v.literal("libre"));
const alcanceV = v.union(v.literal("producto"), v.literal("categoria"), v.literal("cuenta"));
const estadoV = v.union(v.literal("borrador"), v.literal("activa"), v.literal("pausada"), v.literal("vencida"));

/** The editable fields of a promo (for `crear`, `actualizar` and `vistaPrevia`). */
const campos = {
  nombre: v.string(),
  tipo: tipoV,
  /** `porcentaje` 1-100, `monto` in cents off each unit, `libre` in cents per person; ignored (stored as 0) for `dosPorUno`. */
  valor: v.optional(v.number()),
  alcance: alcanceV,
  productIds: v.optional(v.array(v.id("products"))),
  categoryIds: v.optional(v.array(v.id("categories"))),
  vigenciaDesde: v.string(),
  vigenciaHasta: v.string(),
  dias: v.array(v.number()),
  horaDesde: v.string(),
  horaHasta: v.string(),
  limiteUsos: v.optional(v.number()),
};

type Campos = {
  nombre: string;
  tipo: Doc<"promos">["tipo"];
  valor?: number;
  alcance: Doc<"promos">["alcance"];
  productIds?: Id<"products">[];
  categoryIds?: Id<"categories">[];
  vigenciaDesde: string;
  vigenciaHasta: string;
  dias: number[];
  horaDesde: string;
  horaHasta: string;
  limiteUsos?: number;
};

const vista = (p: Doc<"promos">) => ({
  id: p._id,
  nombre: p.nombre,
  tipo: p.tipo,
  valor: p.valor,
  alcance: p.alcance,
  productIds: p.productIds ?? [],
  categoryIds: p.categoryIds ?? [],
  vigenciaDesde: p.vigenciaDesde,
  vigenciaHasta: p.vigenciaHasta,
  dias: p.dias,
  horaDesde: p.horaDesde,
  horaHasta: p.horaHasta,
  limiteUsos: p.limiteUsos ?? null,
  usosUsados: p.usosUsados,
  estado: p.estado,
  creadoEn: p.creadoEn,
  actualizadoEn: p.actualizadoEn,
});

/** S14: a deleted promo does not exist for the panel, the engine or Hoy. */
const viva = (p: Doc<"promos"> | null): Doc<"promos"> => {
  if (p === null || p.eliminada === true) throw accessError("NOT_FOUND");
  return p;
};

/** eliminar-entidades S5: a soft-deleted product or category cannot be put in a promo. */
const existeViva = (fila: { eliminada?: boolean } | null) => fila !== null && fila.eliminada !== true;

const unicos = <T extends string>(xs: readonly T[] | undefined) => (xs === undefined ? undefined : [...new Set(xs)]);

/**
 * S11: validates and normalizes the fields (ids deduplicated, ids of the other scope dropped, `dias`
 * sorted and unique, `valor` 0 for 2x1). Throws INVALID_INPUT with the Spanish message; reads only.
 */
async function normalizar(ctx: QueryCtx, c: Campos) {
  const productIds = c.alcance === "producto" ? unicos(c.productIds) : undefined;
  const categoryIds = c.alcance === "categoria" ? unicos(c.categoryIds) : undefined;
  const valor = c.tipo === "dosPorUno" ? 0 : (c.valor ?? Number.NaN);
  const entrada: EntradaPromo = { ...c, nombre: c.nombre, valor, productIds, categoryIds };
  const problema = validarPromo(entrada);
  if (problema !== null) throw accessError("INVALID_INPUT", problema);
  for (const id of productIds ?? []) if (!existeViva(await ctx.db.get(id))) throw accessError("INVALID_INPUT", MENSAJES_PROMO.productoInexistente);
  for (const id of categoryIds ?? []) if (!existeViva(await ctx.db.get(id))) throw accessError("INVALID_INPUT", MENSAJES_PROMO.categoriaInexistente);
  return {
    nombre: c.nombre.trim(),
    tipo: c.tipo,
    valor,
    alcance: c.alcance,
    productIds,
    categoryIds,
    vigenciaDesde: c.vigenciaDesde,
    vigenciaHasta: c.vigenciaHasta,
    dias: [...new Set(c.dias)].sort((a, b) => a - b),
    horaDesde: c.horaDesde,
    horaHasta: c.horaHasta,
    limiteUsos: c.limiteUsos,
  };
}

async function productosDelBar(ctx: QueryCtx): Promise<ProductoPromo[]> {
  return (await ctx.db.query("products").collect()).filter((p) => p.eliminada !== true).map((p) => ({ id: p._id, nombre: p.nombre, categoryId: p.categoryId, precio: p.precio }));
}

/** The warnings (never blocking) of a promo about to be saved against the others still alive. */
async function avisosDe(ctx: QueryCtx, entrada: EntradaPromo, excluir?: Id<"promos">) {
  const otras = (await ctx.db.query("promos").collect()).filter((p) => p._id !== excluir && p.estado !== "vencida" && p.eliminada !== true);
  return avisosPromo(
    entrada,
    otras.map((p) => ({ ...p, id: p._id })),
    await productosDelBar(ctx),
  );
}

/** First instant after the last validity day, in the bar's zone. */
function finDeVigencia(vigenciaHasta: string, zonaHoraria: string) {
  const [y, m, d] = vigenciaHasta.split("-").map(Number);
  const sig = new Date(Date.UTC(y, m - 1, d + 1));
  return wallToUtc(sig.getUTCFullYear(), sig.getUTCMonth() + 1, sig.getUTCDate(), 0, 0, zonaHoraria);
}

async function programarVencimiento(ctx: { db: QueryCtx["db"]; scheduler: { runAt: (t: number, f: typeof internal.promos.vencer, a: { recordId: Id<"promos"> }) => Promise<unknown> } }, p: Doc<"promos">) {
  const { zonaHoraria } = await getConfiguracion(ctx);
  await ctx.scheduler.runAt(finDeVigencia(p.vigenciaHasta, zonaHoraria), internal.promos.vencer, { recordId: p._id });
}

/** Audit action of each allowed state change (S11). */
const ACCION_ESTADO: Record<string, "promos.activate" | "promos.pause" | "promos.resume" | "promos.expire"> = {
  "borrador>activa": "promos.activate",
  "activa>pausada": "promos.pause",
  "pausada>activa": "promos.resume",
  "activa>vencida": "promos.expire",
};

export const listar = authQuery({
  args: { estado: v.optional(estadoV) },
  permission: "promos.manage",
  handler: async (ctx, args) => {
    const todas = args.estado === undefined ? await ctx.db.query("promos").collect() : await ctx.db.query("promos").withIndex("by_estado", (q) => q.eq("estado", args.estado!)).collect();
    return todas
      .filter((p) => p.eliminada !== true)
      .sort((a, b) => b._creationTime - a._creationTime)
      .map(vista);
  },
});

export const obtener = authQuery({
  args: { promoId: v.id("promos") },
  permission: "promos.manage",
  handler: async (ctx, args) => {
    return vista(viva(await ctx.db.get(args.promoId)));
  },
});

/**
 * promos-2x1-claro S4: products whose 2x1 applies to an item loaded now; the waiter's comanda shows the hint on them.
 * The rule uses the SERVER's `Date.now()`, never the client's. Convex does not re-run a query when time passes, so
 * `minuto` (the client's `Math.floor(Date.now() / 60000)`, advanced every minute) is only a cache buster: it makes the
 * subscription re-run each minute and the hint follows the window boundaries. Its value is ignored.
 */
export const dosPorUnoActivos = authQuery({
  args: { minuto: v.number() },
  permission: "orders.create",
  handler: async (ctx) => productosConDosPorUno(ctx.db, Date.now()),
});

/**
 * S1 S11 (L10, L11a): saving activates: the promo is stored `activa` and its automatic `vencida` is scheduled. One whose
 * last day has already passed is rejected (it would be born expired). Returns the id and the (non-blocking) warnings.
 */
export const crear = authMutation({
  args: campos,
  permission: "promos.manage",
  handler: async (ctx, args) => {
    const n = await normalizar(ctx, args);
    const { zonaHoraria } = await getConfiguracion(ctx);
    const now = Date.now();
    if (now >= finDeVigencia(n.vigenciaHasta, zonaHoraria)) throw accessError("CONFLICT", MENSAJES_PROMO.vigenciaTerminada);
    const avisos = await avisosDe(ctx, n);
    const id = await ctx.db.insert("promos", {
      ...n,
      usosUsados: 0,
      estado: "activa",
      creadoPor: ctx.user._id,
      creadoEn: now,
      actualizadoPor: ctx.user._id,
      actualizadoEn: now,
    });
    await audit(ctx, { accion: "promos.create", entidad: "promos", id, antes: null, despues: vista((await ctx.db.get(id))!) });
    await programarVencimiento(ctx, (await ctx.db.get(id))!);
    return { id, avisos };
  },
});

/**
 * S11: edits the fields (not the uses) and keeps the state: a `pausada` promo stays `pausada`. A legacy `borrador` (no
 * longer produced) becomes `activa` when saved (L11a). A `vencida` promo is not edited; a deleted one is NOT_FOUND.
 */
export const actualizar = authMutation({
  args: { promoId: v.id("promos"), ...campos },
  permission: "promos.manage",
  handler: async (ctx, { promoId, ...args }) => {
    const p = viva(await ctx.db.get(promoId));
    if (p.estado === "vencida") throw accessError("CONFLICT", MENSAJES_PROMO.vencidaNoSeEdita);
    const n = await normalizar(ctx, args);
    const { zonaHoraria } = await getConfiguracion(ctx);
    const activaAhora = p.estado === "borrador";
    if (activaAhora && Date.now() >= finDeVigencia(n.vigenciaHasta, zonaHoraria)) throw accessError("CONFLICT", MENSAJES_PROMO.vigenciaTerminada);
    const avisos = await avisosDe(ctx, n, promoId);
    await ctx.db.patch(promoId, { ...n, ...(activaAhora ? { estado: "activa" as const } : {}), actualizadoPor: ctx.user._id, actualizadoEn: Date.now() });
    const despues = (await ctx.db.get(promoId))!;
    await audit(ctx, { accion: "promos.update", entidad: "promos", id: promoId, antes: vista(p), despues: vista(despues) });
    if (despues.estado === "activa" && (activaAhora || p.vigenciaHasta !== n.vigenciaHasta)) await programarVencimiento(ctx, despues);
    return { id: promoId, avisos };
  },
});

/**
 * S11: `activa` -> `pausada` <-> `activa`; `activa` -> `vencida`. Any other change is rejected. `borrador` -> `activa`
 * stays allowed only for legacy rows (nothing creates a `borrador` any more). A deleted promo is NOT_FOUND.
 */
export const cambiarEstado = authMutation({
  args: { promoId: v.id("promos"), estado: estadoV },
  permission: "promos.manage",
  handler: async (ctx, args) => {
    const p = viva(await ctx.db.get(args.promoId));
    if (!transicionPermitida(p.estado, args.estado)) throw accessError("INVALID_TRANSITION", MENSAJES_PROMO.transicion);
    if (args.estado === "activa") {
      const { zonaHoraria } = await getConfiguracion(ctx);
      if (Date.now() >= finDeVigencia(p.vigenciaHasta, zonaHoraria)) throw accessError("CONFLICT", MENSAJES_PROMO.vigenciaTerminada);
    }
    await ctx.db.patch(p._id, { estado: args.estado as EstadoPromo, actualizadoPor: ctx.user._id, actualizadoEn: Date.now() });
    const despues = (await ctx.db.get(p._id))!;
    await audit(ctx, { accion: ACCION_ESTADO[`${p.estado}>${args.estado}`], entidad: "promos", id: p._id, antes: vista(p), despues: vista(despues) });
    if (args.estado === "activa") await programarVencimiento(ctx, despues);
    return vista(despues);
  },
});

/**
 * S14 (L10, L11b): soft delete, in any state. Marks the promo `eliminada` (who and when), keeps the row so the snapshots
 * and usage counts of the items that hold it stay valid, and writes `promos.delete` with the promo as it was in `antes`.
 * The already scheduled `vencer` is neutralized there (it ignores a deleted promo). Deleting twice is NOT_FOUND.
 */
export const eliminar = authMutation({
  args: { promoId: v.id("promos") },
  permission: "promos.manage",
  handler: async (ctx, args) => {
    const p = viva(await ctx.db.get(args.promoId));
    await ctx.db.patch(p._id, { eliminada: true, eliminadaEn: Date.now(), eliminadaPor: ctx.user._id });
    await audit(ctx, { accion: "promos.delete", entidad: "promos", id: p._id, antes: vista(p), despues: null });
    return null;
  },
});

/** S11 "vista previa al guardar": example prices of each product the (unsaved) promo covers, plus the warnings. */
export const vistaPreviaPromo = authQuery({
  args: { ...campos, promoId: v.optional(v.id("promos")) },
  permission: "promos.manage",
  handler: async (ctx, { promoId, ...args }) => {
    const n = await normalizar(ctx, args);
    return { ejemplos: vistaPrevia(n, await productosDelBar(ctx)), avisos: await avisosDe(ctx, n, promoId) };
  },
});

/**
 * S11: scheduled at the end of the validity when a promo turns `activa` (or its end changes). An
 * `activa` promo whose last day has passed becomes `vencida`; any other state is left alone. If the
 * validity was extended since, it waits for the new end. Idempotent. The engine ignores a promo out
 * of its validity anyway, so this only keeps the stored state true.
 */
export const vencer = internalRecordMutation({
  table: "promos",
  handler: async (ctx) => {
    const p = await ctx.db.get(ctx.record._id as Id<"promos">);
    if (p === null || p.eliminada === true || p.estado !== "activa") return null;
    const { zonaHoraria } = await getConfiguracion(ctx);
    const fin = finDeVigencia(p.vigenciaHasta, zonaHoraria);
    const now = Date.now();
    if (now < fin) {
      await ctx.scheduler.runAt(fin, internal.promos.vencer, { recordId: p._id });
      return null;
    }
    await ctx.db.patch(p._id, { estado: "vencida", actualizadoEn: now });
    // The system did it: no actor.
    await audit(ctx, { accion: "promos.expire", entidad: "promos", id: p._id, antes: vista(p), despues: vista((await ctx.db.get(p._id))!) });
    return null;
  },
});
