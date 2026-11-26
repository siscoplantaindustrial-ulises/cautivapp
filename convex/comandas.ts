import { v } from "convex/values";
import { avisarPedidoNuevo } from "./_lib/avisosPedido";
import { itemsDeSesion } from "./_lib/comandas";
import { cuentaDeSesion } from "./_lib/cuenta";
import { pedidosCobrados } from "./_lib/descuentos";
import { accessError } from "./_lib/errors";
import { MESAS_MSG, sesionAbierta } from "./_lib/mesas";
import { cobrarManualMesa } from "./_lib/pagosMesaManual";
import { medioManualValidator } from "./_lib/pagosOrden";
import { armarItems, itemInput } from "./_lib/pedidos";
import { rutearItems } from "./_lib/sectores";
import { authMutation, authQuery } from "./_lib/wrappers";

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

/**
 * S4: the Mesa screen; the open session's items with their state, never amounts. The id
 * comes from the URL (`/mozo/mesa/[id]`), so a malformed or foreign id reads as null.
 */
export const mesa = authQuery({
  args: { mesaId: v.string() },
  permission: "orders.read",
  handler: async (ctx, args) => {
    const mesaId = ctx.db.normalizeId("tables", args.mesaId);
    const mesa = mesaId === null ? null : await ctx.db.get(mesaId);
    if (mesa === null) return null;
    const sector = mesa.sectorId === undefined ? null : await ctx.db.get(mesa.sectorId);
    const s = await sesionAbierta(ctx.db, mesa._id);
    const filas = s === null ? [] : await itemsDeSesion(ctx.db, s._id);
    // descuentos-puntuales: the same "paid" rule as the discount backend (any payment received on the order).
    const cobrados = await pedidosCobrados(ctx.db, filas);
    return {
      mesa: { _id: mesa._id, numero: mesa.numero, sector: sector?.nombre ?? null },
      sesion: s === null ? null : { _id: s._id, comensales: s.comensales, abiertaEn: s.abiertaEn },
      items: filas.map(({ item, order, anulado }) => ({
        _id: item._id,
        orderId: item.orderId,
        nombre: item.nombre,
        variantes: item.variantes.map((x) => x.opcion),
        cantidad: item.cantidad,
        notas: item.notas ?? null,
        estado: item.estadoPreparacion,
        anulado,
        motivoAnulacion: item.motivoAnulacion ?? null,
        pagado: cobrados.has(order._id),
      })),
    };
  },
});

/**
 * cuenta-en-vivo S9: the same bill the diner sees, for the table's open session. The id comes
 * from the URL, so a malformed or foreign id, or a table without an open session, reads as null.
 */
export const cuenta = authQuery({
  args: { mesaId: v.string() },
  permission: "orders.read",
  handler: async (ctx, args) => {
    const mesaId = ctx.db.normalizeId("tables", args.mesaId);
    if (mesaId === null) return null;
    const s = await sesionAbierta(ctx.db, mesaId);
    return s === null ? null : cuentaDeSesion(ctx.db, s._id);
  },
});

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

/**
 * cuenta-en-vivo S10: collects the whole saldo of the table's open session by hand. pago-en-mesa
 * T3 (ADR-010): it is now ONE session payment (`cobrarManualMesa`, forma `todo`; partial amounts and
 * parts are `pagosMesa:cobrarManual`). The optional `clave` makes a double tap return the first
 * payment. The id comes from the URL, like `cuenta`, so a malformed id is
 * not found; a table without an open session is a CONFLICT, as in `enviar`.
 */
export const cobrar = authMutation({
  args: { mesaId: v.string(), medio: medioManualValidator, clave: v.optional(v.string()) },
  permission: "payments.register",
  handler: async (ctx, args) => {
    const mesaId = ctx.db.normalizeId("tables", args.mesaId);
    const mesa = mesaId === null ? null : await ctx.db.get(mesaId);
    if (mesa === null) throw accessError("NOT_FOUND");
    const s = await sesionAbierta(ctx.db, mesa._id);
    if (s === null) throw accessError("CONFLICT", MESAS_MSG.sinSesion);
    const r = await cobrarManualMesa(ctx, s._id, { forma: "todo", medio: args.medio, clave: args.clave });
    return { pagos: 1, total: r.monto };
  },
});
