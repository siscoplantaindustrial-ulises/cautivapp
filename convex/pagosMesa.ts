import { v } from "convex/values";
import { accessError } from "./_lib/errors";
import { sesionAbierta, sesionDelAcceso } from "./_lib/mesas";
import { cotizarPago, dividirSesion, estadoDePago } from "./_lib/pagosMesa";
import { authQuery, publicMutation, publicQuery } from "./_lib/wrappers";

/**
 * pago-en-mesa T1 (ADR-010, S2-S5 S12-S14): what a diner with access sees and chooses before
 * paying the table. The session always comes from the access token (never from the client). The
 * client only picks the forma, the parts or the amount, and the tip (R1); the server computes the
 * amount. Starting the payment (hold + Mercado Pago) is T2.
 */

const forma = v.union(v.literal("todo"), v.literal("partes"), v.literal("monto"));

/** R1 S8 S13: the amount for a forma, with the tip kept apart; recalculated on every read. Null without access. */
export const cotizar = publicQuery({
  args: { qrId: v.string(), token: v.string(), forma, monto: v.optional(v.number()), propina: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    if (r === null) return null;
    const estado = await estadoDePago(ctx.db, r.sesion);
    const q = cotizarPago({
      forma: args.forma,
      monto: args.monto,
      propina: args.propina,
      disponible: estado.disponible,
      division: estado.division,
    });
    return { ...q, disponible: estado.disponible, division: estado.division };
  },
});

/** S12: "falta" at once (saldo with holds taken off), the split ("faltan 2 de 3") and the derived "pagada". */
export const estado = publicQuery({
  args: { qrId: v.string(), token: v.string() },
  handler: async (ctx, args) => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    return r === null ? null : estadoDePago(ctx.db, r.sesion);
  },
});

/** The same state for the waiter, by table (the id comes from the URL, like `comandas:cuenta`). */
export const estadoDeMesa = authQuery({
  args: { mesaId: v.string() },
  permission: "payments.register",
  handler: async (ctx, args) => {
    const mesaId = ctx.db.normalizeId("tables", args.mesaId);
    if (mesaId === null) return null;
    const s = await sesionAbierta(ctx.db, mesaId);
    return s === null ? null : estadoDePago(ctx.db, s);
  },
});

/**
 * S3: the first diner who picks equal parts fixes how many people share the table; any diner can
 * change it while no part is paid or in progress. Participants 2-30.
 */
export const dividir = publicMutation({
  args: { qrId: v.string(), token: v.string(), partes: v.number() },
  handler: async (ctx, args) => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    if (r === null) throw accessError("NOT_FOUND");
    return dividirSesion(ctx.db, r.sesion, args.partes);
  },
});

