import { contarPagosEnRevision, contarReservasPorLlegar, contarTakeAway, contarViandas } from "./_lib/contadores";
import { authQuery, can } from "./_lib/wrappers";

/**
 * panel-contadores S3 S4: one live query with the number of things waiting in each panel
 * tab, keyed by the tab href. A tab only appears for members with its permission, so the
 * counts never leak data a member could not open. Take away and viandas need `orders.read`;
 * Pagos needs `payments.refund`; Reservas needs `reservations.manage`. Any active member may call it: the result is filtered here.
 */
export const contadores = authQuery({
  args: {},
  permission: "member",
  handler: async (ctx) => {
    const out: Record<string, number> = {};
    if (can(ctx, "orders.read")) {
      out["/panel/pedidos"] = await contarTakeAway(ctx);
      out["/panel/viandas"] = await contarViandas(ctx);
    }
    if (can(ctx, "payments.refund")) out["/panel/pagos"] = await contarPagosEnRevision(ctx);
    if (can(ctx, "reservations.manage")) out["/panel/reservas"] = await contarReservasPorLlegar(ctx);
    return out;
  },
});
