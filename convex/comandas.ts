import { v } from "convex/values";
import { avisarPedidoNuevo } from "./_lib/avisosPedido";
import { accessError } from "./_lib/errors";
import { MESAS_MSG, sesionAbierta } from "./_lib/mesas";
import { armarItems, itemInput } from "./_lib/pedidos";
import { rutearItems } from "./_lib/sectores";
import { authMutation } from "./_lib/wrappers";

/**
 * comandas-mozo (docs/features/comandas-mozo.md): the waiter sends a table's items to the
 * kitchen. Each "Enviar" is a new mesa order of the table's open session (L2, R1).
 */

export const COMANDAS_MSG = {
  clave: "La clave de envío no es válida.",
  claveUsada: "Esa clave de envío ya se usó en otra mesa.",
} as const;

/** The client generates it once per send and reuses it on every retry (S11). */
const CLAVE = /^[A-Za-z0-9_-]{16,64}$/;

/** S3 S7 S8 S11: several items sent together; the same `clave` never creates a second order. */
export const enviar = authMutation({
  args: { mesaId: v.id("tables"), clave: v.string(), items: v.array(itemInput) },
  permission: "orders.create",
  handler: async (ctx, args) => {
    if (!CLAVE.test(args.clave)) throw accessError("INVALID_INPUT", COMANDAS_MSG.clave);
    const previo = await ctx.db
      .query("orders")
      .withIndex("by_clave_envio", (q) => q.eq("claveEnvio", args.clave))
      .first();
    if (previo !== null) {
      // R2: a retry of a send already stored, even if the session closed since then.
      const sesion = previo.sessionId === undefined ? null : await ctx.db.get(previo.sessionId);
      if (sesion?.tableId !== args.mesaId) throw accessError("CONFLICT", COMANDAS_MSG.claveUsada);
      return { id: previo._id };
    }
    const sesion = await sesionAbierta(ctx.db, args.mesaId);
    if (sesion === null) throw accessError("CONFLICT", MESAS_MSG.sinSesion);
    const items = await rutearItems(ctx, await armarItems(ctx, args.items, Date.now()));
    const id = await ctx.db.insert("orders", {
      canal: "mesa",
      estado: "pendiente",
      creadoPor: ctx.user._id,
      sessionId: sesion._id,
      claveEnvio: args.clave,
    });
    for (const item of items) await ctx.db.insert("orderItems", { ...item, orderId: id });
    // avisos S4: enqueued only, as in `orders.crear`; the send never reverts the order.
    await avisarPedidoNuevo(ctx, { _id: id, canal: "mesa" }, items);
    return { id };
  },
});
