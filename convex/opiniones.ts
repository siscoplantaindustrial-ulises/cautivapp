import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { getConfiguracion } from "./_lib/configuracion";
import { accessError } from "./_lib/errors";
import { OPINIONES_MSG, OPINIONES_POR_VENTANA, OPINION_MAX, OPINION_VENTANA_MS } from "./_lib/opiniones";
import { largoVisible } from "./_lib/texto";
import { fechaDelBar } from "./_lib/viandas";
import { authQuery, publicMutation } from "./_lib/wrappers";

/**
 * Quejas y reseñas: anonymous by design. Only the text is stored. The handler never reads the
 * caller's identity (even with a session open), table or device, and nothing may be added here
 * that identifies the diner: the screen promises it.
 */
export const enviar = publicMutation({
  args: { texto: v.string() },
  handler: async (ctx, args) => {
    const texto = args.texto.trim();
    if (texto === "") throw accessError("INVALID_INPUT", OPINIONES_MSG.vacia);
    if (largoVisible(texto) > OPINION_MAX) throw accessError("INVALID_INPUT", OPINIONES_MSG.larga);
    // The limit is for the whole bar: a limit per person would need to identify them.
    const recientes = await ctx.db
      .query("opiniones")
      .withIndex("by_creation_time", (q) => q.gt("_creationTime", Date.now() - OPINION_VENTANA_MS))
      .take(OPINIONES_POR_VENTANA);
    if (recientes.length >= OPINIONES_POR_VENTANA) throw accessError("CONFLICT", OPINIONES_MSG.muchas);
    await ctx.db.insert("opiniones", { texto });
    return null;
  },
});

/** Newest first. Only the day, not the time: with the time, staff could work out who wrote it. */
export const lista = authQuery({
  args: { paginationOpts: paginationOptsValidator },
  permission: "reports.read",
  handler: async (ctx, { paginationOpts }) => {
    const { zonaHoraria } = await getConfiguracion(ctx);
    const r = await ctx.db.query("opiniones").order("desc").paginate(paginationOpts);
    return {
      ...r,
      page: r.page.map((o) => ({ id: o._id, texto: o.texto, dia: fechaDelBar(o._creationTime, zonaHoraria) })),
    };
  },
});
