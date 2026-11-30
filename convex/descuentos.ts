import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { audit } from "./_lib/audit";
import { itemsDeSesion } from "./_lib/comandas";
import { getLimitesDescuento } from "./_lib/configuracion";
import {
  avisarDescuento,
  avisarPendiente,
  DESCUENTOS_MSG,
  descuentoPorItem,
  descuentosAplicados,
  evaluarDescuento,
  montosDeDescuentos,
  pedidosCobrados,
  superaLimite,
  usuariosConPermiso,
} from "./_lib/descuentos";
import { accessError } from "./_lib/errors";
import { COMENSALES_MAX, MESAS_MSG, sesionAbierta } from "./_lib/mesas";
import { asegurarSinPagoEnCurso, PAGOS_MESA_MSG } from "./_lib/pagosMesa";
import { subtotalConPromo } from "./_lib/pedidos";
import { quitarPromosAnfitrion } from "./_lib/promosPedido";
import { descuentosAnfitrion, PRESENTES_MIN, RESERVAS_MESA_MSG, vistaReservaDeMesa } from "./_lib/reservasMesa";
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
 * `autorizadoPor` (R1) and the owners get an aviso (S8). S10: with the per-role limit on and
 * exceeded it is stored `pendiente_aprobacion` instead (the approvers get the aviso).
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
    // pago-en-mesa (L4): the bill must not move under a hold or a payment in progress.
    await asegurarSinPagoEnCurso(ctx.db, sesion._id, PAGOS_MESA_MSG.descuento);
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
    // reservas S12: a whole-bill discount leaves out the items already at 100 % (net 0: the anfitrión's, or any
    // 100 % item discount): they are not in its base nor in its split. Partially discounted items stay.
    if (args.alcance === "sesion") afectados = afectados.filter((i) => subtotalConPromo(filas[i].item) - yaDescontado[i] > 0);
    const disponible = afectados.reduce((a, i) => a + subtotalConPromo(filas[i].item) - yaDescontado[i], 0);
    if (disponible <= 0) throw accessError("CONFLICT", DESCUENTOS_MSG.nadaPendiente);
    if (args.tipo === "monto" && args.valor > disponible) throw accessError("INVALID_INPUT", DESCUENTOS_MSG.montoExcede);

    // S10 R2: with the limit on and over it, the discount waits for approval and counts for nothing.
    // Whoever holds `discounts.approve` is never limited: they could approve it themselves.
    const itemsAfectados = afectados.map((i) => filas[i].item._id);
    const limites = await getLimitesDescuento(ctx);
    let pendiente = false;
    if (limites.activo && !ctx.permissions.has("discounts.approve")) {
      const { monto } = evaluarDescuento({ alcance: args.alcance, tipo: args.tipo, valor: args.valor, itemsAfectados }, filas, cobrados, await descuentosAplicados(ctx.db, sesion._id));
      pendiente = superaLimite(limites.roles.find((l) => l.rol === ctx.role.clave), args, monto, disponible);
    }
    const estado = pendiente ? "pendiente_aprobacion" : "aplicado";

    const id = await ctx.db.insert("discounts", {
      sessionId: sesion._id,
      alcance: args.alcance,
      orderItemId: args.itemId,
      itemsAfectados,
      tipo: args.tipo,
      valor: args.valor,
      origen: "manual",
      estado,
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
      despues: { sessionId: sesion._id, alcance: args.alcance, orderItemId: args.itemId, tipo: args.tipo, valor: args.valor, estado },
      motivo,
      autorizadoPor: args.autorizadoPor,
    });
    // S8 S10: each discount notifies the owners once: when it is loaded, or (pending) with the approvers' aviso.
    if (pendiente) await avisarPendiente(ctx, { _id: id, alcance: args.alcance }, mesa.numero);
    else await avisarDescuento(ctx, { _id: id, alcance: args.alcance }, mesa.numero);
    return { id };
  },
});

/**
 * reservas S10 (descuentos R6): what the waiter needs to apply the anfitrión benefit on the table's open
 * session: the linked reservation (its nombre is the host: the one who booked; never the phone), whether the
 * benefit is already applied and the live items with what each still costs (`neto`). `elegible` = not voided,
 * not paid and with something left. A table without an open session reads as no reservation.
 */
export const anfitrion = authQuery({
  args: { mesaId: v.string() },
  permission: "discounts.apply",
  handler: async (ctx, args) => {
    const mesaId = ctx.db.normalizeId("tables", args.mesaId);
    const sesion = mesaId === null ? null : await sesionAbierta(ctx.db, mesaId);
    const reserva = sesion?.reservaId === undefined ? null : await ctx.db.get(sesion.reservaId);
    if (sesion === null || reserva === null) return { reserva: null, aplicado: false, items: [] };
    const filas = await itemsDeSesion(ctx.db, sesion._id);
    const cobrados = await pedidosCobrados(ctx.db, filas);
    const descontado = descuentoPorItem(await descuentosAplicados(ctx.db, sesion._id), filas);
    return {
      reserva: vistaReservaDeMesa(reserva),
      aplicado: (await descuentosAnfitrion(ctx.db, sesion._id)).length > 0,
      items: filas.flatMap((f, i) => {
        if (f.anulado) return [];
        const neto = subtotalConPromo(f.item) - descontado[i];
        return [{ itemId: f.item._id, nombre: f.item.nombre, cantidad: f.item.cantidad, neto, elegible: neto > 0 && !cobrados.has(f.order._id) }];
      }),
    };
  },
});

/**
 * reservas S10 (descuentos R6): the anfitrión benefit. On a table whose session has a linked reservation, the
 * waiter confirms the `presentes` (5 or more) and marks the host's items; each gets a 100 % discount
 * (`origen` "anfitrion", one `orderItems` row per discount like any item discount), applied at once: no
 * per-role limit, no approval, also on show nights. Once per session (a voided benefit can be applied again);
 * the host is the person who booked, so no authorizer is picked: `autorizadoPor` is the waiter. All items are
 * checked before any write: paid, voided, fully discounted or foreign ones reject the whole action. The same
 * `clave` never repeats it (retry returns the same discounts).
 */
export const aplicarAnfitrion = authMutation({
  args: { mesaId: v.string(), clave: v.string(), presentes: v.number(), itemIds: v.array(v.id("orderItems")) },
  permission: "discounts.apply",
  handler: async (ctx, args) => {
    if (!CLAVE.test(args.clave)) throw accessError("INVALID_INPUT", DESCUENTOS_MSG.clave);
    const mesaId = ctx.db.normalizeId("tables", args.mesaId);
    const mesa = mesaId === null ? null : await ctx.db.get(mesaId);
    if (mesa === null) throw accessError("NOT_FOUND");
    const claveDe = (k: number) => `anf:${args.clave}:${k}`;
    const previas: Id<"discounts">[] = [];
    for (let k = 0; ; k++) {
      const previo = await ctx.db.query("discounts").withIndex("by_idempotency_key", (q) => q.eq("idempotencyKey", claveDe(k))).first();
      if (previo === null) break;
      if ((await ctx.db.get(previo.sessionId))?.tableId !== mesa._id) throw accessError("CONFLICT", DESCUENTOS_MSG.claveUsada);
      previas.push(previo._id);
    }
    if (previas.length > 0) return { ids: previas };

    const sesion = await sesionAbierta(ctx.db, mesa._id);
    if (sesion === null) throw accessError("CONFLICT", MESAS_MSG.sinSesion);
    const reserva = sesion.reservaId === undefined ? null : await ctx.db.get(sesion.reservaId);
    if (reserva === null) throw accessError("CONFLICT", RESERVAS_MESA_MSG.sinReserva);
    if (!Number.isInteger(args.presentes) || args.presentes < PRESENTES_MIN || args.presentes > COMENSALES_MAX) {
      throw accessError("INVALID_INPUT", RESERVAS_MESA_MSG.presentes);
    }
    if ((await descuentosAnfitrion(ctx.db, sesion._id)).length > 0) throw accessError("CONFLICT", RESERVAS_MESA_MSG.anfitrionAplicado);
    const itemIds = [...new Set(args.itemIds)];
    if (itemIds.length === 0) throw accessError("INVALID_INPUT", RESERVAS_MESA_MSG.sinItems);
    await asegurarSinPagoEnCurso(ctx.db, sesion._id, PAGOS_MESA_MSG.descuento);

    const filas = await itemsDeSesion(ctx.db, sesion._id);
    const cobrados = await pedidosCobrados(ctx.db, filas);
    const descontado = descuentoPorItem(await descuentosAplicados(ctx.db, sesion._id), filas);
    for (const itemId of itemIds) {
      const i = filas.findIndex((f) => f.item._id === itemId);
      if (i < 0) throw accessError("NOT_FOUND");
      if (filas[i].anulado) throw accessError("CONFLICT", DESCUENTOS_MSG.itemAnulado);
      if (cobrados.has(filas[i].order._id)) throw accessError("CONFLICT", DESCUENTOS_MSG.itemPagado);
      if (subtotalConPromo(filas[i].item) - descontado[i] <= 0) throw accessError("CONFLICT", DESCUENTOS_MSG.nadaPendiente);
    }

    const motivo = `Anfitrión: reserva de ${reserva.nombre} · ${args.presentes} presentes`;
    const ids: Id<"discounts">[] = [];
    for (const [k, itemId] of itemIds.entries()) {
      const id = await ctx.db.insert("discounts", {
        sessionId: sesion._id,
        alcance: "item",
        orderItemId: itemId,
        itemsAfectados: [itemId],
        tipo: "porcentaje",
        valor: 100,
        origen: "anfitrion",
        estado: "aplicado",
        motivo,
        aplicadoPor: ctx.user._id,
        autorizadoPor: ctx.user._id,
        idempotencyKey: claveDe(k),
        creadoEn: Date.now(),
      });
      ids.push(id);
      await audit(ctx, {
        accion: "discounts.host",
        entidad: "discounts",
        id,
        antes: null,
        despues: { sessionId: sesion._id, alcance: "item", orderItemId: itemId, tipo: "porcentaje", valor: 100, estado: "aplicado", reservaId: reserva._id, presentes: args.presentes },
        motivo,
        autorizadoPor: ctx.user._id,
      });
    }
    // promos S10 (L3f): the host's items drop their promo, give its uses back and the 2x1 pairs of the table are recomputed.
    await quitarPromosAnfitrion(ctx, sesion._id, itemIds);
    return { ids };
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
    // blindaje-qa M2: a closed table has a closed bill; its discounts stay as they were.
    if ((await ctx.db.get(d.sessionId))?.estado !== "abierta") throw accessError("CONFLICT", MESAS_MSG.sinSesion);
    await asegurarSinPagoEnCurso(ctx.db, d.sessionId, PAGOS_MESA_MSG.descuento);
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

/** The motivo of an approval decision is optional: blank = none. */
const motivoOpcional = (m: string | undefined) => (m === undefined || m.trim() === "" ? undefined : motivoValido(m));

/**
 * S10 R2: pending discounts of every table, oldest first, for the approvals screen. `monto` is what
 * each would take off the bill now; `aprobable` / `conflicto` say whether approving would be
 * refused now (item paid, nothing left, amount no longer fits, table closed) and why.
 */
export const pendientes = authQuery({
  args: {},
  permission: "discounts.approve",
  handler: async (ctx) => {
    const lista = (await ctx.db.query("discounts").withIndex("by_estado", (q) => q.eq("estado", "pendiente_aprobacion")).collect()).sort(
      (a, b) => a._creationTime - b._creationTime,
    );
    const persona = async (id: Id<"users">) => {
      const u = await ctx.db.get(id);
      return u === null ? null : { _id: u._id, nombre: u.nombre };
    };
    return Promise.all(
      lista.map(async (d) => {
        const sesion = await ctx.db.get(d.sessionId);
        const mesa = sesion === null ? null : await ctx.db.get(sesion.tableId);
        const item = d.orderItemId === undefined ? null : await ctx.db.get(d.orderItemId);
        const filas = await itemsDeSesion(ctx.db, d.sessionId);
        const evaluado = evaluarDescuento(d, filas, await pedidosCobrados(ctx.db, filas), await descuentosAplicados(ctx.db, d.sessionId));
        const conflicto = sesion?.estado === "abierta" ? evaluado.conflicto : MESAS_MSG.sinSesion;
        return {
          _id: d._id,
          mesaNumero: mesa?.numero ?? null,
          alcance: d.alcance,
          itemNombre: item?.nombre ?? null,
          tipo: d.tipo,
          valor: d.valor,
          monto: conflicto === null ? evaluado.monto : 0,
          motivo: d.motivo,
          aplicadoPor: await persona(d.aplicadoPor),
          autorizadoPor: await persona(d.autorizadoPor),
          creadoEn: d.creadoEn,
          aprobable: conflicto === null,
          conflicto,
        };
      }),
    );
  },
});

/**
 * S10 R2: approves a `pendiente_aprobacion` discount: it becomes `aplicado` and counts. It is
 * re-validated now, as when loading: the table still open, the affected items still unpaid and
 * the amount still within what is left; otherwise `CONFLICT` (Spanish message) and nothing changes.
 * No owner aviso here: the approvers' aviso already was the owners' one (S8, once per discount).
 */
export const aprobar = authMutation({
  args: { discountId: v.id("discounts") },
  permission: "discounts.approve",
  handler: async (ctx, args) => {
    const d = await ctx.db.get(args.discountId);
    if (d === null) throw accessError("NOT_FOUND");
    if (d.estado !== "pendiente_aprobacion") throw accessError("INVALID_TRANSITION");
    const sesion = await ctx.db.get(d.sessionId);
    if (sesion?.estado !== "abierta") throw accessError("CONFLICT", MESAS_MSG.sinSesion);
    // Approving applies it to the bill: same guard as `aplicar`.
    await asegurarSinPagoEnCurso(ctx.db, d.sessionId, PAGOS_MESA_MSG.descuento);
    const filas = await itemsDeSesion(ctx.db, d.sessionId);
    const { conflicto, itemsAfectados } = evaluarDescuento(d, filas, await pedidosCobrados(ctx.db, filas), await descuentosAplicados(ctx.db, d.sessionId));
    if (conflicto !== null) throw accessError("CONFLICT", conflicto);
    // reservas S12: a whole-bill discount is frozen again without the items that went to net 0 while it waited.
    await ctx.db.patch(d._id, { estado: "aplicado", resueltoPor: ctx.user._id, resueltoEn: Date.now(), itemsAfectados });
    await audit(ctx, {
      accion: "discounts.approve",
      entidad: "discounts",
      id: d._id,
      antes: { estado: "pendiente_aprobacion" },
      despues: { estado: "aplicado" },
    });
    return null;
  },
});

/** S10 R2: rejects a `pendiente_aprobacion` discount (`rechazado`, never counts), with an optional motivo. */
export const rechazar = authMutation({
  args: { discountId: v.id("discounts"), motivo: v.optional(v.string()) },
  permission: "discounts.approve",
  handler: async (ctx, args) => {
    const d = await ctx.db.get(args.discountId);
    if (d === null) throw accessError("NOT_FOUND");
    if (d.estado !== "pendiente_aprobacion") throw accessError("INVALID_TRANSITION");
    const motivo = motivoOpcional(args.motivo);
    await ctx.db.patch(d._id, { estado: "rechazado", resueltoPor: ctx.user._id, resueltoEn: Date.now(), motivoResolucion: motivo });
    await audit(ctx, {
      accion: "discounts.reject",
      entidad: "discounts",
      id: d._id,
      antes: { estado: "pendiente_aprobacion" },
      despues: { estado: "rechazado" },
      motivo,
    });
    return null;
  },
});
