import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { accionValidator, entidadValidator } from "./_lib/auditCatalog";
import { accessError } from "./_lib/errors";
import { authQuery } from "./_lib/wrappers";

/**
 * Read side of the ledger (RF2). Reading only: there is no function that edits or
 * deletes audit rows (R1) and writing is internal (`_lib/audit.ts`, S10).
 */

/**
 * Newest first, always paginated (§13). Filters: fecha desde/hasta (inclusive,
 * ms), usuario, acción, entidad. The most selective one picks the index; the rest
 * are applied as a filter on top of it.
 */
export const list = authQuery({
  args: {
    paginationOpts: paginationOptsValidator,
    desde: v.optional(v.number()),
    hasta: v.optional(v.number()),
    userId: v.optional(v.id("users")),
    accion: v.optional(accionValidator),
    entidad: v.optional(entidadValidator),
  },
  permission: "audit.read",
  handler: async (ctx, { paginationOpts, desde, hasta, userId, accion, entidad }) => {
    if (
      (desde !== undefined && !Number.isFinite(desde)) ||
      (hasta !== undefined && !Number.isFinite(hasta))
    ) {
      throw accessError("INVALID_INPUT");
    }
    if (desde !== undefined && hasta !== undefined && desde > hasta) {
      throw accessError("INVALID_INPUT");
    }
    const lower = desde ?? 0;
    const upper = hasta ?? Number.MAX_SAFE_INTEGER;
    const rows = ctx.db.query("auditLog");
    const indexed =
      userId !== undefined
        ? rows.withIndex("by_user", (q) =>
            q.eq("userId", userId).gte("fecha", lower).lte("fecha", upper),
          )
        : accion !== undefined
          ? rows.withIndex("by_accion", (q) =>
              q.eq("accion", accion).gte("fecha", lower).lte("fecha", upper),
            )
          : entidad !== undefined
            ? rows.withIndex("by_entidad", (q) =>
                q.eq("entidad", entidad).gte("fecha", lower).lte("fecha", upper),
              )
            : rows.withIndex("by_fecha", (q) => q.gte("fecha", lower).lte("fecha", upper));
    const rest = [
      ...(userId !== undefined && accion !== undefined ? [["accion", accion] as const] : []),
      ...((userId !== undefined || accion !== undefined) && entidad !== undefined
        ? [["entidad", entidad] as const]
        : []),
    ];
    const ordered = indexed.order("desc");
    const result = await (
      rest.length === 0
        ? ordered
        : ordered.filter((q) => q.and(...rest.map(([field, value]) => q.eq(q.field(field), value))))
    ).paginate(paginationOpts);

    const names = new Map<Id<"users">, string | null>();
    const nameOf = async (id: Id<"users"> | undefined) => {
      if (id === undefined) return null;
      if (!names.has(id)) names.set(id, (await ctx.db.get(id))?.nombre ?? null);
      return names.get(id) ?? null;
    };
    const page = [];
    for (const row of result.page) {
      page.push({
        id: row._id,
        fecha: row.fecha,
        userId: row.userId ?? null,
        actorNombre: await nameOf(row.userId),
        accion: row.accion,
        entidad: row.entidad,
        entidadId: row.entidadId,
        antes: row.antes,
        despues: row.despues,
        motivo: row.motivo ?? null,
        autorizadoPorNombre: await nameOf(row.autorizadoPor),
      });
    }
    return { ...result, page };
  },
});

/**
 * Options for the "usuario" filter: every user with a membership (any estado),
 * bounded by the staff size. Only id and display name: no email, no tokens.
 */
export const actores = authQuery({
  args: {},
  permission: "audit.read",
  handler: async (ctx) => {
    const out: { userId: Id<"users">; nombre: string }[] = [];
    for (const m of await ctx.db.query("memberships").collect()) {
      if (m.userId === undefined) continue;
      const user = await ctx.db.get(m.userId);
      if (user !== null) out.push({ userId: user._id, nombre: user.nombre });
    }
    return out.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  },
});
