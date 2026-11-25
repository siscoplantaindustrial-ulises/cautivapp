import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { audit } from "./_lib/audit";
import { itemsDeSesion } from "./_lib/comandas";
import {
  avisarDescuento,
  DESCUENTOS_MSG,
  descuentoPorItem,
  descuentosAplicados,
  montosDeDescuentos,
  pedidosCobrados,
  usuariosConPermiso,
} from "./_lib/descuentos";
import { accessError } from "./_lib/errors";
import { MESAS_MSG, sesionAbierta } from "./_lib/mesas";
import { subtotal } from "./_lib/pedidos";
import { authMutation, authQuery } from "./_lib/wrappers";

/**
 * descuentos-puntuales T1 (docs/features/descuentos-puntuales.md): the waiter loads, sees and
 * voids a discount on the bill of a table's open session or on one of its items. The money is
 * computed on read (`_lib/descuentos.ts`); here only the discount itself is written.
 */

/** The client generates it once per send and reuses it on every retry (R5, as `comandas:enviar`). */
const CLAVE = /^[A-Za-z0-9_-]{16,64}$/;
const MOTIVO_MAX = 500;

/** R1: the motivo is trimmed, mandatory and at most 500 characters. */
function motivoValido(motivo: string): string {
  const limpio = motivo.trim();
  if (limpio === "" || limpio.length > MOTIVO_MAX) throw accessError("INVALID_INPUT", DESCUENTOS_MSG.motivo);
  return limpio;
}

/**
 * S3 R1: who can authorize a discount, to pick from in the form: the bar's active users with
 * `discounts.approve`. Only id and name: nothing else of a person leaves the server.
 */
export const autorizadores = authQuery({
  args: {},
  permission: "discounts.apply",
  handler: async (ctx) => {
    const lista: { _id: Id<"users">; nombre: string }[] = [];
    for (const id of new Set(await usuariosConPermiso(ctx, "discounts.approve"))) {
      const u = await ctx.db.get(id);
      if (u !== null) lista.push({ _id: u._id, nombre: u.nombre });
    }
    return lista.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  },
});

/**
 * S2 S4 RF1: the discounts of the table's open session, oldest first, in every state. `monto`
 * is what an `aplicado` one takes off the bill now (0 otherwise); `anulable` tells whether it can
 * still be voided (aplicado and nothing it affects is paid). The id comes from the URL, so a
 * malformed id or a table without an open session reads as an empty list.
 */
export const deSesion = authQuery({
  args: { mesaId: v.string() },
  permission: "discounts.apply",
  handler: async (ctx, args) => {
    const mesaId = ctx.db.normalizeId("tables", args.mesaId);
    const sesion = mesaId === null ? null : await sesionAbierta(ctx.db, mesaId);
    if (sesion === null) return [];
    const filas = await itemsDeSesion(ctx.db, sesion._id);
    const cobrados = await pedidosCobrados(ctx.db, filas);
    const todos = (await ctx.db.query("discounts").withIndex("by_session", (q) => q.eq("sessionId", sesion._id)).collect()).sort(
      (a, b) => a._creationTime - b._creationTime,
    );
    const aplicados = todos.filter((d) => d.estado === "aplicado");
    const montos = new Map(montosDeDescuentos(aplicados, filas).map((m, k) => [aplicados[k]._id, m]));
    const persona = async (id: Id<"users">) => {
      const u = await ctx.db.get(id);
      return u === null ? null : { _id: u._id, nombre: u.nombre };
    };
    return Promise.all(
      todos.map(async (d) => {
        const item = d.orderItemId === undefined ? null : await ctx.db.get(d.orderItemId);
        return {
          _id: d._id,
          alcance: d.alcance,
          itemId: d.orderItemId ?? null,
          itemNombre: item?.nombre ?? null,
          tipo: d.tipo,
          valor: d.valor,
          motivo: d.motivo,
          estado: d.estado,
          monto: montos.get(d._id) ?? 0,
          aplicadoPor: await persona(d.aplicadoPor),
          autorizadoPor: await persona(d.autorizadoPor),
          creadoEn: d.creadoEn,
          anulable:
            d.estado === "aplicado" &&
            !filas.some((f) => !f.anulado && cobrados.has(f.order._id) && d.itemsAfectados.includes(f.item._id)),
        };
      }),
    );
  },
});

/**
 * S1 S3 S4 S6 S7: loads a discount on the bill of the table's open session (`alcance` "sesion":
 * only the unpaid, non-voided items) or on one item (`alcance` "item" with `itemId`). The same
 * `clave` never creates a second discount (R5), even if the session closed since then.
 * Everything is checked before any write; the discount is audited with its motivo and
 * `autorizadoPor` (R1) and the owners get an aviso (S8).
 */
export const aplicar = authMutation({
  args: {
    mesaId: v.string(),
    clave: v.string(),
    alcance: v.union(v.literal("sesion"), v.literal("item")),
    itemId: v.optional(v.id("orderItems")),
    tipo: v.union(v.literal("porcentaje"), v.literal("monto")),
    valor: v.number(),
    motivo: v.string(),
    autorizadoPor: v.id("users"),
  },
  permission: "discounts.apply",
  handler: async (ctx, args) => {
    if (!CLAVE.test(args.clave)) throw accessError("INVALID_INPUT", DESCUENTOS_MSG.clave);
    const mesaId = ctx.db.normalizeId("tables", args.mesaId);
    const mesa = mesaId === null ? null : await ctx.db.get(mesaId);
    if (mesa === null) throw accessError("NOT_FOUND");
    const previo = await ctx.db
      .query("discounts")
      .withIndex("by_idempotency_key", (q) => q.eq("idempotencyKey", args.clave))
      .first();
    if (previo !== null) {
      // R5: a retry of a send already stored, even if the session closed since then.
      const sesionPrevia = await ctx.db.get(previo.sessionId);
      if (sesionPrevia?.tableId !== mesa._id) throw accessError("CONFLICT", DESCUENTOS_MSG.claveUsada);
      return { id: previo._id };
    }

    if ((args.alcance === "item") !== (args.itemId !== undefined)) throw accessError("INVALID_INPUT", DESCUENTOS_MSG.alcance);
    // S7: percentage 1–100; a monto is a whole number of cents above 0 (and ≤ what it affects, below).
    if (args.tipo === "porcentaje" && !(args.valor >= 1 && args.valor <= 100)) {
      throw accessError("INVALID_INPUT", DESCUENTOS_MSG.porcentaje);
    }
    if (args.tipo === "monto" && !(Number.isSafeInteger(args.valor) && args.valor > 0)) {
      throw accessError("INVALID_INPUT", DESCUENTOS_MSG.monto);
    }
    const motivo = motivoValido(args.motivo);
    // S3: the authorizer is chosen from the list of `autorizadores`, never any user.
    if (!(await usuariosConPermiso(ctx, "discounts.approve")).includes(args.autorizadoPor)) {
      throw accessError("INVALID_INPUT", DESCUENTOS_MSG.autorizador);
    }

    const sesion = await sesionAbierta(ctx.db, mesa._id);
    if (sesion === null) throw accessError("CONFLICT", MESAS_MSG.sinSesion);
    const filas = await itemsDeSesion(ctx.db, sesion._id);
    const cobrados = await pedidosCobrados(ctx.db, filas);

    // S1 S4: what the discount affects, frozen now: the one item, or the unpaid non-voided items.
    let afectados: number[];
    if (args.alcance === "item") {
      const posicion = filas.findIndex((f) => f.item._id === args.itemId);
      if (posicion < 0) throw accessError("NOT_FOUND");
      if (filas[posicion].anulado) throw accessError("CONFLICT", DESCUENTOS_MSG.itemAnulado);
      if (cobrados.has(filas[posicion].order._id)) throw accessError("CONFLICT", DESCUENTOS_MSG.itemPagado);
      afectados = [posicion];
    } else {
      afectados = filas.flatMap((f, i) => (!f.anulado && !cobrados.has(f.order._id) ? [i] : []));
    }
    // S5 S7: what those items still have after the discounts already applied.
    const yaDescontado = descuentoPorItem(await descuentosAplicados(ctx.db, sesion._id), filas);
    const disponible = afectados.reduce((a, i) => a + subtotal(filas[i].item) - yaDescontado[i], 0);
    if (disponible <= 0) throw accessError("CONFLICT", DESCUENTOS_MSG.nadaPendiente);
    if (args.tipo === "monto" && args.valor > disponible) throw accessError("INVALID_INPUT", DESCUENTOS_MSG.montoExcede);

    const id = await ctx.db.insert("discounts", {
      sessionId: sesion._id,
      alcance: args.alcance,
      orderItemId: args.itemId,
      itemsAfectados: afectados.map((i) => filas[i].item._id),
      tipo: args.tipo,
      valor: args.valor,
      origen: "manual",
      estado: "aplicado",
      motivo,
      aplicadoPor: ctx.user._id,
      autorizadoPor: args.autorizadoPor,
      idempotencyKey: args.clave,
      creadoEn: Date.now(),
    });
    await audit(ctx, {
      accion: "discounts.apply",
      entidad: "discounts",
      id,
      antes: null,
      despues: { sessionId: sesion._id, alcance: args.alcance, orderItemId: args.itemId, tipo: args.tipo, valor: args.valor, estado: "aplicado" },
      motivo,
      autorizadoPor: args.autorizadoPor,
    });
    await avisarDescuento(ctx, { _id: id, alcance: args.alcance }, mesa.numero);
    return { id };
  },
});

/**
 * S2 S4 RF1: voids an `aplicado` discount (the row stays, `anulado`), with an optional motivo
 * and audit. Not once anything it affects is paid (R3): the discount is then part of what was charged.
 */
export const anular = authMutation({
  args: { discountId: v.id("discounts"), motivo: v.optional(v.string()) },
  permission: "discounts.apply",
  handler: async (ctx, args) => {
    const d = await ctx.db.get(args.discountId);
    if (d === null) throw accessError("NOT_FOUND");
    if (d.estado !== "aplicado") throw accessError("INVALID_TRANSITION");
    const motivo = args.motivo === undefined || args.motivo.trim() === "" ? undefined : motivoValido(args.motivo);
    const filas = await itemsDeSesion(ctx.db, d.sessionId);
    const cobrados = await pedidosCobrados(ctx.db, filas);
    if (filas.some((f) => !f.anulado && cobrados.has(f.order._id) && d.itemsAfectados.includes(f.item._id))) {
      throw accessError("CONFLICT", DESCUENTOS_MSG.anularPagado);
    }
    await ctx.db.patch(d._id, { estado: "anulado", anuladoPor: ctx.user._id, anuladoEn: Date.now(), motivoAnulacion: motivo });
    await audit(ctx, {
      accion: "discounts.void",
      entidad: "discounts",
      id: d._id,
      antes: { estado: "aplicado" },
      despues: { estado: "anulado" },
      motivo,
    });
    return null;
  },
});
