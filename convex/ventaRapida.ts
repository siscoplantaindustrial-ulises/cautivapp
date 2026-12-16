import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { audit } from "./_lib/audit";
import { validNombre, validPrecio } from "./_lib/carta";
import { accessError } from "./_lib/errors";
import { estaDisponible } from "./_lib/tiempo";
import {
  CATEGORIA_ATAJOS,
  persona,
  restarUnidad,
  sumarUnidad,
  totalesDe,
  turnoAbierto,
  VENTA_RAPIDA_MSG,
  vistaLineas,
} from "./_lib/ventaRapida";
import { authMutation, authQuery } from "./_lib/wrappers";

/**
 * Venta rápida (odd/tasks/venta-rapida.md, S1-S3 S5 S7 S9): the bar counter used after table
 * service. Every function needs `quickSales.manage` (encargado and dueño by default).
 *
 * API (money in integer cents, as `products.precio`):
 * - `abrir()` -> { turnoId }                       S9. At most one open shift; else CONFLICT.
 * - `agregar({ productId })` -> null               S2. +1 unit; snapshots name/category/price.
 * - `quitar({ productId })` -> null                S7. -1 unit; the line goes at 0.
 * - `deshacer()` -> null                           S7. Reverts the latest add still in effect.
 * - `cerrar()` -> { turnoId }                      S4. Freezes the shift; there is no open one after.
 * - `actual()` -> shift | null                     S1 S3. Lines, total, item count, puedeDeshacer.
 * - `carta()` -> categories with products          S1. The sellable grid.
 * - `historial({ paginationOpts })` -> page        S5. Closed shifts, newest first.
 * - `detalle({ turnoId })` -> closed shift         S5. Full detail.
 * - T7 (S12) atajos: shortcut items only this screen sees ("Fernet 2x1"), table `ventaRapidaAtajos`.
 *   `atajos()` -> all, in order (the grid shows the active ones); `crearAtajo({ nombre, precio })` -> { atajoId };
 *   `editarAtajo({ atajoId, nombre?, precio?, activo? })` -> null; `eliminarAtajo({ atajoId })` -> null (soft delete, audited); `agregarAtajo({ atajoId })` / `quitarAtajo({ atajoId })`
 *   work as `agregar` / `quitar` (line with `atajoId` instead of `productId`, category "Atajos"; same undo log).
 *   Invalid nombre/precio -> INVALID_INPUT; unknown, deleted or inactive atajo when selling -> NOT_FOUND; deleted atajo on edit/delete -> NOT_FOUND.
 * Errors: no open shift -> INVALID_TRANSITION; product not sellable or line not in the ticket
 * -> NOT_FOUND; nothing to undo -> INVALID_TRANSITION. Messages: `VENTA_RAPIDA_MSG`.
 *
 * Not audited: shift operations (the shift itself records who opened/closed it and when, and a tap is a
 * counter, not a sensitive operation). Only `eliminarAtajo` writes an audit row.
 */

/** S9: opens the shift. Two simultaneous opens conflict on the index read: one wins, the other fails. */
export const abrir = authMutation({
  args: {},
  permission: "quickSales.manage",
  handler: async (ctx) => {
    const abierto = await ctx.db
      .query("ventaRapidaTurnos")
      .withIndex("by_estado_abiertoEn", (q) => q.eq("estado", "abierto"))
      .first();
    if (abierto !== null) throw accessError("CONFLICT", VENTA_RAPIDA_MSG.yaAbierto);
    const turnoId = await ctx.db.insert("ventaRapidaTurnos", {
      estado: "abierto",
      abiertoEn: Date.now(),
      abiertoPor: ctx.user._id,
      lineas: [],
      acciones: [],
      total: 0,
      cantidadItems: 0,
    });
    return { turnoId };
  },
});

/**
 * S2: adds one unit. Sellable = the product and its category are active (what the public carta
 * shows); anything else is NOT_FOUND. A sold-out product (`agotadoHasta`) CAN be sold: the counter
 * records what physically left the bar, so a stale "agotado" flag must not block it (the grid
 * flags it with `disponible: false`). The price is read once, when the product first enters the
 * shift; a product taken to 0 and added again is snapshotted anew.
 */
export const agregar = authMutation({
  args: { productId: v.id("products") },
  permission: "quickSales.manage",
  handler: async (ctx, { productId }) => {
    const turno = await turnoAbierto(ctx.db);
    const product = await ctx.db.get(productId);
    const category = product === null ? null : await ctx.db.get(product.categoryId);
    if (product === null || product.eliminada === true || !product.activo || category === null || !category.activa || category.eliminada === true) {
      throw accessError("NOT_FOUND", VENTA_RAPIDA_MSG.sinProducto);
    }
    const lineas = sumarUnidad(turno.lineas, {
      productId,
      nombre: product.nombre,
      categoria: category.nombre,
      precioUnitario: product.precio,
    });
    await ctx.db.patch(turno._id, { lineas, acciones: [...turno.acciones, productId], ...totalesDe(lineas) });
    return null;
  },
});

/** S12: like `agregar` for an atajo. Inactive or deleted -> NOT_FOUND. */
export const agregarAtajo = authMutation({
  args: { atajoId: v.id("ventaRapidaAtajos") },
  permission: "quickSales.manage",
  handler: async (ctx, { atajoId }) => {
    const turno = await turnoAbierto(ctx.db);
    const atajo = await ctx.db.get(atajoId);
    if (atajo === null || atajo.eliminada === true || !atajo.activo) throw accessError("NOT_FOUND", VENTA_RAPIDA_MSG.sinAtajo);
    const lineas = sumarUnidad(turno.lineas, {
      atajoId,
      nombre: atajo.nombre,
      categoria: CATEGORIA_ATAJOS,
      precioUnitario: atajo.precio,
    });
    await ctx.db.patch(turno._id, { lineas, acciones: [...turno.acciones, atajoId], ...totalesDe(lineas) });
    return null;
  },
});

/** S12: like `quitar` for an atajo (works even if the atajo was deactivated meanwhile: the line is a snapshot). */
export const quitarAtajo = authMutation({
  args: { atajoId: v.id("ventaRapidaAtajos") },
  permission: "quickSales.manage",
  handler: async (ctx, { atajoId }) => {
    const turno = await turnoAbierto(ctx.db);
    const k = turno.acciones.lastIndexOf(atajoId);
    if (k === -1) throw accessError("NOT_FOUND", VENTA_RAPIDA_MSG.fueraDelTicket);
    const lineas = restarUnidad(turno.lineas, atajoId);
    await ctx.db.patch(turno._id, {
      lineas,
      acciones: turno.acciones.filter((_, i) => i !== k),
      ...totalesDe(lineas),
    });
    return null;
  },
});

/** S12: every atajo (active or not) in creation order, for the grid and the editor; no shift needed. */
export const atajos = authQuery({
  args: {},
  permission: "quickSales.manage",
  handler: async (ctx) => {
    const todos = (await ctx.db.query("ventaRapidaAtajos").withIndex("by_orden").collect()).filter((a) => a.eliminada !== true);
    return todos.map((a) => ({ _id: a._id, nombre: a.nombre, precio: a.precio, activo: a.activo, orden: a.orden }));
  },
});

/** S12: creates an active atajo at the end of the list. Name trimmed and non-empty, price integer cents > 0. */
export const crearAtajo = authMutation({
  args: { nombre: v.string(), precio: v.number() },
  permission: "quickSales.manage",
  handler: async (ctx, args) => {
    const nombre = validNombre(args.nombre);
    const precio = validPrecio(args.precio);
    const ultimo = await ctx.db.query("ventaRapidaAtajos").withIndex("by_orden").order("desc").first();
    const atajoId = await ctx.db.insert("ventaRapidaAtajos", {
      nombre,
      precio,
      activo: true,
      orden: (ultimo?.orden ?? 0) + 1,
    });
    return { atajoId };
  },
});

/** S12: changes nombre, precio and/or activo. Shifts already holding the atajo keep their snapshot. */
export const editarAtajo = authMutation({
  args: {
    atajoId: v.id("ventaRapidaAtajos"),
    nombre: v.optional(v.string()),
    precio: v.optional(v.number()),
    activo: v.optional(v.boolean()),
  },
  permission: "quickSales.manage",
  handler: async (ctx, { atajoId, nombre, precio, activo }) => {
    const nuevo = {
      ...(nombre === undefined ? {} : { nombre: validNombre(nombre) }),
      ...(precio === undefined ? {} : { precio: validPrecio(precio) }),
      ...(activo === undefined ? {} : { activo }),
    };
    const atajo = await ctx.db.get(atajoId);
    if (atajo === null || atajo.eliminada === true) throw accessError("NOT_FOUND", VENTA_RAPIDA_MSG.sinAtajo);
    await ctx.db.patch(atajoId, nuevo);
    return null;
  },
});

/**
 * eliminar-entidades S5/S6: soft delete of an atajo (shifts reference it by id). It leaves the management list and
 * the grid, and edit / sell / delete again are NOT_FOUND. Lines already in a shift (open or closed) are snapshots and
 * stay as they are: they render, can still be removed with `quitarAtajo`, and the shift closes normally.
 * Writes `ventaRapidaAtajos.delete` with the atajo as it was in `antes`.
 */
export const eliminarAtajo = authMutation({
  args: { atajoId: v.id("ventaRapidaAtajos") },
  permission: "quickSales.manage",
  handler: async (ctx, { atajoId }) => {
    const antes = await ctx.db.get(atajoId);
    if (antes === null || antes.eliminada === true) throw accessError("NOT_FOUND", VENTA_RAPIDA_MSG.sinAtajo);
    await ctx.db.patch(atajoId, { eliminada: true, eliminadaEn: Date.now(), eliminadaPor: ctx.user._id });
    await audit(ctx, { accion: "ventaRapidaAtajos.delete", entidad: "ventaRapidaAtajos", id: atajoId, antes, despues: null });
    return null;
  },
});

/** S7: one unit less of the line; the matching add leaves the undo log, so `deshacer` stays consistent. */
export const quitar = authMutation({
  args: { productId: v.id("products") },
  permission: "quickSales.manage",
  handler: async (ctx, { productId }) => {
    const turno = await turnoAbierto(ctx.db);
    const k = turno.acciones.lastIndexOf(productId);
    if (k === -1) throw accessError("NOT_FOUND", VENTA_RAPIDA_MSG.fueraDelTicket);
    const lineas = restarUnidad(turno.lineas, productId);
    await ctx.db.patch(turno._id, {
      lineas,
      acciones: turno.acciones.filter((_, i) => i !== k),
      ...totalesDe(lineas),
    });
    return null;
  },
});

/** S7: reverts the most recent add still in effect; repeated calls walk back through the adds. */
export const deshacer = authMutation({
  args: {},
  permission: "quickSales.manage",
  handler: async (ctx) => {
    const turno = await turnoAbierto(ctx.db);
    const ultimo = turno.acciones.at(-1);
    if (ultimo === undefined) throw accessError("INVALID_TRANSITION", VENTA_RAPIDA_MSG.nadaParaDeshacer);
    const lineas = restarUnidad(turno.lineas, ultimo);
    await ctx.db.patch(turno._id, { lineas, acciones: turno.acciones.slice(0, -1), ...totalesDe(lineas) });
    return null;
  },
});

/**
 * S4/S5: closes the open shift, freezing it (who, when, lines, total, item count). An empty
 * shift may be closed: that is how a mistaken "Abrir" is left; it shows as $ 0 in the history
 * (the UI may disable it). The undo log is dropped: nothing can be undone in a closed shift.
 */
export const cerrar = authMutation({
  args: {},
  permission: "quickSales.manage",
  handler: async (ctx) => {
    const turno = await turnoAbierto(ctx.db);
    await ctx.db.patch(turno._id, {
      estado: "cerrado",
      cerradoEn: Date.now(),
      cerradoPor: ctx.user._id,
      acciones: [],
      ...totalesDe(turno.lineas),
    });
    return { turnoId: turno._id };
  },
});

/** S1 S3: the open shift with its lines, or null when closed. */
export const actual = authQuery({
  args: {},
  permission: "quickSales.manage",
  handler: async (ctx) => {
    const turno = await ctx.db
      .query("ventaRapidaTurnos")
      .withIndex("by_estado_abiertoEn", (q) => q.eq("estado", "abierto"))
      .first();
    if (turno === null) return null;
    return {
      turnoId: turno._id,
      abiertoEn: turno.abiertoEn,
      abiertoPor: await persona(ctx.db, turno.abiertoPor),
      lineas: vistaLineas(turno.lineas),
      total: turno.total,
      cantidadItems: turno.cantidadItems,
      puedeDeshacer: turno.acciones.length > 0,
    };
  },
});

/**
 * S1: the grid. Active categories in order, each with its active products in order (empty
 * categories are left out), with the current price in cents and photo. `disponible` is the
 * agotado flag: informative only, see `agregar`.
 */
export const carta = authQuery({
  args: {},
  permission: "quickSales.manage",
  handler: async (ctx) => {
    const now = Date.now();
    const out = [];
    for (const c of await ctx.db.query("categories").withIndex("by_orden").collect()) {
      if (!c.activa || c.eliminada === true) continue;
      const products = await ctx.db
        .query("products")
        .withIndex("by_category_orden", (q) => q.eq("categoryId", c._id))
        .collect();
      const productos = await Promise.all(
        products
          .filter((p) => p.activo && p.eliminada !== true)
          .map(async (p) => ({
            _id: p._id,
            nombre: p.nombre,
            precio: p.precio,
            fotoUrl: p.fotoId === undefined ? null : await ctx.storage.getUrl(p.fotoId),
            disponible: estaDisponible(p, now),
          })),
      );
      if (productos.length > 0) out.push({ categoryId: c._id, nombre: c.nombre, productos });
    }
    return out;
  },
});

/** S5: closed shifts, newest first (by opening time), paginated. Summary only; see `detalle`. */
export const historial = authQuery({
  args: { paginationOpts: paginationOptsValidator },
  permission: "quickSales.manage",
  handler: async (ctx, { paginationOpts }) => {
    const result = await ctx.db
      .query("ventaRapidaTurnos")
      .withIndex("by_estado_abiertoEn", (q) => q.eq("estado", "cerrado"))
      .order("desc")
      .paginate(paginationOpts);
    const page = await Promise.all(
      result.page.map(async (t) => ({
        turnoId: t._id,
        abiertoEn: t.abiertoEn,
        cerradoEn: t.cerradoEn!,
        total: t.total,
        cantidadItems: t.cantidadItems,
        abiertoPor: await persona(ctx.db, t.abiertoPor),
        cerradoPor: await persona(ctx.db, t.cerradoPor),
      })),
    );
    return { ...result, page };
  },
});

/** S5: one closed shift in full. The id comes from the URL: a malformed, unknown or still-open one is NOT_FOUND. */
export const detalle = authQuery({
  args: { turnoId: v.string() },
  permission: "quickSales.manage",
  handler: async (ctx, args) => {
    const id: Id<"ventaRapidaTurnos"> | null = ctx.db.normalizeId("ventaRapidaTurnos", args.turnoId);
    const turno = id === null ? null : await ctx.db.get(id);
    if (turno === null || turno.estado !== "cerrado") throw accessError("NOT_FOUND");
    return {
      turnoId: turno._id,
      abiertoEn: turno.abiertoEn,
      abiertoPor: await persona(ctx.db, turno.abiertoPor),
      cerradoEn: turno.cerradoEn!,
      cerradoPor: await persona(ctx.db, turno.cerradoPor),
      lineas: vistaLineas(turno.lineas),
      total: turno.total,
      cantidadItems: turno.cantidadItems,
    };
  },
});
