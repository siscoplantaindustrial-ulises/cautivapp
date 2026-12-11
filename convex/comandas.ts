import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { avisarPedidoNuevo } from "./_lib/avisosPedido";
import { itemsDeSesion } from "./_lib/comandas";
import { cuentaDeSesion } from "./_lib/cuenta";
import { pedidosCobrados } from "./_lib/descuentos";
import { accessError } from "./_lib/errors";
import { MESAS_MSG, sesionAbierta } from "./_lib/mesas";
import { cobrarManualMesa } from "./_lib/pagosMesaManual";
import { medioManualValidator } from "./_lib/pagosOrden";
import { armarItems, estadoPorItems, itemInput } from "./_lib/pedidos";
import { personaRef, resolverPersona } from "./_lib/personas";
import { cargaLibre, libreDeItem, libresVigentes, marcaPorLaLibre, prepararCargaMesa } from "./_lib/promosPedido";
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
        libre: libreDeItem(item),
      })),
      // promo-libre L3a: the libres open now, for the comanda (to load them and to offer "va por la libre").
      libres: await libresVigentes(ctx.db, Date.now()),
    };
  },
});

/**
 * cuenta-en-vivo S9: the same bill the diner sees, for the table's open session. The id comes
 * from the URL, so a malformed or foreign id, or a table without an open session, reads as null.
 */
export const cuenta = authQuery({
  args: { mesaId: v.string() },
  // roles-y-acceso S8 (blindaje-qa): the bill with amounts is for who sells (mozo, encargado, dueño), not the kitchen.
  permission: "orders.create",
  handler: async (ctx, args) => {
    const mesaId = ctx.db.normalizeId("tables", args.mesaId);
    if (mesaId === null) return null;
    const s = await sesionAbierta(ctx.db, mesaId);
    return s === null ? null : cuentaDeSesion(ctx.db, s._id);
  },
});

/** pago-por-items S2: an item of the comanda, optionally "a nombre de" a person (it wins over the comanda's). */
const itemComanda = v.object({ ...itemInput.fields, ...marcaPorLaLibre, persona: v.optional(personaRef) });
/** promo-libre L3b: the libre loaded for `cantidad` people, optionally "a nombre de" a person. */
const libreComanda = v.object({ ...cargaLibre.fields, persona: v.optional(personaRef) });

/**
 * S3 S7 S8 S11: several items sent together; the same `clave` never creates a second order.
 * pago-por-items S2: `persona` puts the whole comanda (or, per item, just that item) "a nombre de" a
 * person of the session: an existing id, or a name that is reused or created in the same call.
 * promo-libre (ADR-013): `libres` loads the libre item (quantity = people) and an item with `porLaLibre` goes out at $0 under it.
 */
export const enviar = authMutation({
  args: { mesaId: v.id("tables"), clave: v.string(), items: v.array(itemComanda), libres: v.optional(v.array(libreComanda)), persona: v.optional(personaRef) },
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
    const entradas = args.items.map((i) => ({ productId: i.productId, opciones: i.opciones, cantidad: i.cantidad, notas: i.notas }));
    const ahora = Date.now();
    // promos S5: the waiter's comanda is the mesa channel; the engine runs on every item as it is created.
    const libres = args.libres ?? [];
    // A comanda of only libre items has no product line; with neither, `armarItems` rejects it as empty.
    const armados = libres.length > 0 && entradas.length === 0 ? [] : await rutearItems(ctx, await armarItems(ctx, entradas, ahora));
    const carga = await prepararCargaMesa(ctx, sesion._id, armados, args.items.map((i) => i.porLaLibre === true), libres, ahora);
    const items = carga.items;
    const personas: (Id<"sessionPersons"> | undefined)[] = [];
    for (const item of args.items) {
      const ref = item.persona ?? args.persona;
      personas.push(ref === undefined ? undefined : await resolverPersona(ctx, sesion._id, ref));
    }
    const personasLibres: (Id<"sessionPersons"> | undefined)[] = [];
    for (const l of libres) {
      const ref = l.persona ?? args.persona;
      personasLibres.push(ref === undefined ? undefined : await resolverPersona(ctx, sesion._id, ref));
    }
    const id = await ctx.db.insert("orders", {
      canal: "mesa",
      estado: "pendiente",
      creadoPor: ctx.user._id,
      sessionId: sesion._id,
      claveEnvio: args.clave,
    });
    for (const [i, item] of items.entries()) {
      const persona = personas[i];
      await ctx.db.insert("orderItems", { ...item, orderId: id, ...(persona === undefined ? {} : { personaIds: [persona], pedidoPor: persona }) });
    }
    for (const [i, item] of carga.libres.entries()) {
      const persona = personasLibres[i];
      await ctx.db.insert("orderItems", { ...item, orderId: id, ...(persona === undefined ? {} : { personaIds: [persona], pedidoPor: persona }) });
    }
    // promo-libre: a comanda of only libre items has nothing to prepare, so the order follows its items from the start.
    const estado = estadoPorItems("pendiente", [...items, ...carga.libres], "mesa");
    if (estado !== "pendiente") await ctx.db.patch(id, { estado });
    // avisos S4: enqueued only, as in `orders.crear`; the send never reverts the order. A comanda of only libre items has nothing to prepare.
    if (items.length > 0) await avisarPedidoNuevo(ctx, { _id: id, canal: "mesa" }, items);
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
