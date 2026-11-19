import { v } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { DEFAULT_CONFIGURACION, getConfiguracion } from "./_lib/configuracion";
import { accessError } from "./_lib/errors";
import { type TakeAway, abiertoEn, franjasDeRetiro, getTakeAway, validarConfigTakeAway } from "./_lib/takeaway";
import { authMutation, authQuery, publicQuery } from "./_lib/wrappers";

/**
 * Take away settings (docs/features/take-away.md S4, S9). The public `estado` tells the
 * customer whether an order can be confirmed now and which pickup franjas are offered;
 * the panel reads and edits the settings (L4: horario and minutes need `settings.manage`,
 * pause and resume need `orders.cancel`).
 */

/** Public: open now, paused, preparación (for "lo antes posible") and pickup franjas. */
export const estado = publicQuery({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const { zonaHoraria, cierreDia } = await getConfiguracion(ctx);
    const cfg = await getTakeAway(ctx);
    return {
      abierto: !cfg.pausado && abiertoEn(now, zonaHoraria, cfg.horario),
      pausado: cfg.pausado,
      preparacionMinutos: cfg.preparacionMinutos,
      franjas: franjasDeRetiro(now, zonaHoraria, cierreDia, cfg),
    };
  },
});

/** Panel: the take away settings. */
export const configuracion = authQuery({
  args: {},
  permission: "orders.read",
  handler: async (ctx) => getTakeAway(ctx),
});

/** Writes the take away settings, creating the settings row with the bar defaults if missing. */
async function escribir(ctx: MutationCtx, cambios: Partial<TakeAway>) {
  const row = await ctx.db.query("configuracion").first();
  const takeAway = { ...(await getTakeAway(ctx)), ...cambios };
  if (row === null) await ctx.db.insert("configuracion", { ...DEFAULT_CONFIGURACION, takeAway });
  else await ctx.db.patch(row._id, { takeAway });
}

export const guardarConfiguracion = authMutation({
  args: {
    horario: v.array(v.object({ dia: v.number(), desde: v.string(), hasta: v.string() })),
    preparacionMinutos: v.number(),
    anticipacionMinutos: v.number(),
  },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    const error = validarConfigTakeAway(args);
    if (error !== null) throw accessError("INVALID_INPUT", error);
    await escribir(ctx, {
      horario: args.horario.map(({ dia, desde, hasta }) => ({ dia, desde, hasta })),
      preparacionMinutos: args.preparacionMinutos,
      anticipacionMinutos: args.anticipacionMinutos,
    });
  },
});

/** S9: pause or resume take away. */
export const cambiarPausa = authMutation({
  args: { pausado: v.boolean() },
  permission: "orders.cancel",
  handler: async (ctx, args) => {
    await escribir(ctx, { pausado: args.pausado });
  },
});
