import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { gruposParaElegir } from "./cartaPublica";
import { audit } from "./_lib/audit";
import { avisarPedidoNuevo } from "./_lib/avisosPedido";
import { itemsDeSesion } from "./_lib/comandas";
import { cuentaDeSesion } from "./_lib/cuenta";
import { pedidosCobrados } from "./_lib/descuentos";
import { accessError } from "./_lib/errors";
import { encolarComanda } from "./_lib/impresion";
import { MESAS_MSG, sesionAbierta } from "./_lib/mesas";
import { cobrarManualMesa } from "./_lib/pagosMesaManual";
import { medioManualValidator } from "./_lib/pagosOrden";
import { armarComodin, armarItems, estadoPorItems, itemInput, itemsDelPedido } from "./_lib/pedidos";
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
  comodinDistinto: "Ese ítem ya se había agregado con otros datos. Revisá la cuenta antes de cargarlo de nuevo.",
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
      sesion: s === null ? null : { _id: s._id, comensales: s.comensales ?? null, referencia: s.referencia ?? null, abiertaEn: s.abiertaEn },
      items: filas.map(({ item, order, anulado }) => ({
        _id: item._id,
        orderId: item.orderId,
        // To repeat it in a new comanda: the product, its options and, when it is of one person only, who (id, never the name).
        productId: item.productId ?? null,
        opciones: item.variantes.map((x) => x.opcionId),
        personaId: item.personaIds?.length === 1 ? item.personaIds[0] : null,
        nombre: item.nombre,
        variantes: item.variantes.map((x) => x.opcion),
        cantidad: item.cantidad,
        media: item.media === true,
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

/**
 * modo-offline: the variants of every product on the carta in one read, so the waiter's device has them
 * before the connection drops (`cartaPublica:plato` answers one product at a time).
 */
export const variantes = authQuery({
  args: {},
  permission: "orders.create",
  handler: async (ctx) => {
    const productos = (await ctx.db.query("products").collect()).filter((p) => p.activo && p.eliminada !== true);
    const todas = await Promise.all(productos.map(async (p) => ({ productId: p._id, grupos: await gruposParaElegir(ctx, p._id) })));
    return todas.filter((p) => p.grupos.length > 0);
  },
});

/** pago-por-items S2: an item of the comanda, optionally "a nombre de" a person (it wins over the comanda's). */
const itemComanda = v.object({ ...itemInput.fields, ...marcaPorLaLibre, persona: v.optional(personaRef) });
/** promo-libre L3b: the libre loaded for `cantidad` people, optionally "a nombre de" a person. */
const libreComanda = v.object({ ...cargaLibre.fields, persona: v.optional(personaRef) });

/** modo-offline: a comanda that waited less than this is an ordinary send. */
const DEMORA_MIN_MS = 60_000;
/** Longer waits are not believable (a wrong device clock): the time taken is not stored. */
const DEMORA_MAX_MS = 12 * 60 * 60_000;

/** When the waiter took a comanda that waited without connection; `demoraMs` is informative and never trusted for prices. */
function tomadaEn(demoraMs: number | undefined, ahora: number): { tomadaEn?: number } {
  if (demoraMs === undefined || !(demoraMs >= DEMORA_MIN_MS && demoraMs <= DEMORA_MAX_MS)) return {};
  return { tomadaEn: Math.round(ahora - demoraMs) };
}

/**
 * S3 S7 S8 S11: several items sent together; the same `clave` never creates a second order.
 * modo-offline: `sessionId` is the session the waiter was loading. A comanda that waited without connection
 * must never land on the next people of the same table. `demoraMs` is how long it waited on the device.
 * pago-por-items S2: `persona` puts the whole comanda (or, per item, just that item) "a nombre de" a
 * person of the session: an existing id, or a name that is reused or created in the same call.
 * promo-libre (ADR-013): `libres` loads the libre item (quantity = people) and an item with `porLaLibre` goes out at $0 under it.
 */
export const enviar = authMutation({
  args: {
    mesaId: v.id("tables"),
    clave: v.string(),
    items: v.array(itemComanda),
    libres: v.optional(v.array(libreComanda)),
    persona: v.optional(personaRef),
    sessionId: v.optional(v.id("tableSessions")),
    demoraMs: v.optional(v.number()),
  },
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
    if (args.sessionId !== undefined && args.sessionId !== sesion._id) throw accessError("CONFLICT", MESAS_MSG.otraSesion);
    const entradas = args.items.map((i) => ({ productId: i.productId, opciones: i.opciones, cantidad: i.cantidad, notas: i.notas, media: i.media }));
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
      ...tomadaEn(args.demoraMs, ahora),
    });
    const itemIds: Id<"orderItems">[] = [];
    for (const [i, item] of items.entries()) {
      const persona = personas[i];
      itemIds.push(await ctx.db.insert("orderItems", { ...item, orderId: id, ...(persona === undefined ? {} : { personaIds: [persona], pedidoPor: persona }) }));
    }
    for (const [i, item] of carga.libres.entries()) {
      const persona = personasLibres[i];
      await ctx.db.insert("orderItems", { ...item, orderId: id, ...(persona === undefined ? {} : { personaIds: [persona], pedidoPor: persona }) });
    }
    // promo-libre: a comanda of only libre items has nothing to prepare, so the order follows its items from the start.
    const estado = estadoPorItems("pendiente", [...items, ...carga.libres], "mesa");
    if (estado !== "pendiente") await ctx.db.patch(id, { estado });
    // Kitchen printer: a retry of the same `clave` returned above, so it never prints twice.
    await encolarComanda(ctx, id, itemIds);
    // avisos S4: enqueued only, as in `orders.crear`; the send never reverts the order. A comanda of only libre items has nothing to prepare.
    if (items.length > 0) await avisarPedidoNuevo(ctx, { _id: id, canal: "mesa" }, items);
    return { id };
  },
});

/**
 * Ítem comodín: adds a charge that is not on the carta (e.g. lending the asador) to the bill of the table's
 * open session, with a free description and amount. It is its own order, already `entregado`: nothing to
 * prepare and no kitchen aviso. Whoever loads the table's orders can add it; it is audited because the price
 * is typed. It is voided like any other item (`orders:anularItem`).
 */
export const agregarComodin = authMutation({
  args: { mesaId: v.id("tables"), clave: v.string(), descripcion: v.string(), monto: v.number() },
  permission: "orders.create",
  handler: async (ctx, args) => {
    if (!CLAVE.test(args.clave)) throw accessError("INVALID_INPUT", COMANDAS_MSG.clave);
    const item = armarComodin(args);
    const previo = await ctx.db
      .query("orders")
      .withIndex("by_clave_envio", (q) => q.eq("claveEnvio", args.clave))
      .first();
    if (previo !== null) {
      const sesionPrevia = previo.sessionId === undefined ? null : await ctx.db.get(previo.sessionId);
      if (sesionPrevia?.tableId !== args.mesaId) throw accessError("CONFLICT", COMANDAS_MSG.claveUsada);
      // A retry after editing the form must not look saved: what is on the bill is the first version.
      const [guardado] = await itemsDelPedido(ctx, previo._id);
      if (guardado?.nombre !== item.nombre || guardado.precioUnitario !== item.precioUnitario) {
        throw accessError("CONFLICT", COMANDAS_MSG.comodinDistinto);
      }
      return { id: previo._id };
    }
    const sesion = await sesionAbierta(ctx.db, args.mesaId);
    if (sesion === null) throw accessError("CONFLICT", MESAS_MSG.sinSesion);
    const id = await ctx.db.insert("orders", {
      canal: "mesa",
      estado: "entregado",
      creadoPor: ctx.user._id,
      sessionId: sesion._id,
      claveEnvio: args.clave,
    });
    const itemId = await ctx.db.insert("orderItems", { ...item, orderId: id });
    await audit(ctx, {
      accion: "orderItems.charge",
      entidad: "orderItems",
      id: itemId,
      antes: null,
      despues: { nombre: item.nombre, precioUnitario: item.precioUnitario, cantidad: item.cantidad },
    });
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
