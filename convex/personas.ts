import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { DatabaseWriter } from "./_generated/server";
import { cuentaDetallada } from "./_lib/cuenta";
import { accessError } from "./_lib/errors";
import { MESAS_MSG, sesionAbierta, sesionDelAcceso } from "./_lib/mesas";
import { PERSONAS_MSG, crearPersona, personaDeSesion } from "./_lib/personas";
import { authMutation, publicMutation } from "./_lib/wrappers";

/**
 * pago-por-items T1 (S2 S3): the people of a table session and the assignment of items to them.
 * The waiter (`orders.create`, like the comanda) and a diner with a valid table access (the token
 * of `mesas:cuenta`) can both do it; only on an open session. The bill by person is part of
 * `mesas:cuenta` and `comandas:cuenta`.
 */

type Ctx = { db: DatabaseWriter };

/**
 * S3 (agent decision L4, narrowed by pago-por-items T2): whether an item can change the people it is assigned to. The item
 * must be a live one of this session and have no item-level coverage, reserved or paid (a person's share or a fraction), and
 * its order must not be covered by the table payments. A payment in process that covers other items, or an amount payment
 * (todo, partes, monto), does not block it.
 */
async function itemAsignable(ctx: Ctx, sessionId: Id<"tableSessions">, itemId: Id<"orderItems">): Promise<Doc<"orderItems">> {
  const item = await ctx.db.get(itemId);
  const order = item === null ? null : await ctx.db.get(item.orderId);
  if (item === null || order === null || order.sessionId !== sessionId) throw accessError("NOT_FOUND");
  if (item.anulado || order.estado === "cancelado") throw accessError("CONFLICT", PERSONAS_MSG.anulado);
  const e = (await cuentaDetallada(ctx.db, sessionId)).porItem.get(item._id);
  if (e === undefined) throw accessError("NOT_FOUND");
  if (e.pagado || e.pagadoU > 0) throw accessError("CONFLICT", PERSONAS_MSG.pagado);
  if (e.reservadoU > 0) throw accessError("CONFLICT", PERSONAS_MSG.enPago);
  return item;
}

const MSG_CAMBIO = "Alguien cambió de quién es este ítem; revisalo.";

/**
 * Replaces the people of an item (none = sin asignar); duplicates collapse. `esperado`: the list the caller started from; when
 * it is given and the item's current list differs (as sets) nothing is written (CONFLICT), so a replacement made from a stale
 * snapshot never overwrites a change somebody else made meanwhile.
 */
async function asignarItem(ctx: Ctx, sessionId: Id<"tableSessions">, itemId: Id<"orderItems">, personaIds: Id<"sessionPersons">[], esperado?: Id<"sessionPersons">[]) {
  const item = await itemAsignable(ctx, sessionId, itemId);
  if (esperado !== undefined) {
    const actuales = new Set<string>(item.personaIds ?? []);
    const previstas = new Set<string>(esperado);
    if (actuales.size !== previstas.size || [...actuales].some((id) => !previstas.has(id))) throw accessError("CONFLICT", MSG_CAMBIO);
  }
  const unicos = [...new Set(personaIds)];
  for (const id of unicos) await personaDeSesion(ctx.db, sessionId, id);
  await ctx.db.patch(item._id, { personaIds: unicos.length === 0 ? undefined : unicos });
  return null;
}

/**
 * Adds or removes ONE person of an item, reading the current list inside the mutation, so two
 * diners acting at once never overwrite each other. Idempotent: a no-op writes nothing.
 */
async function ajustarItem(ctx: Ctx, sessionId: Id<"tableSessions">, itemId: Id<"orderItems">, personaId: Id<"sessionPersons">, accion: "sumar" | "quitar") {
  const item = await itemAsignable(ctx, sessionId, itemId);
  await personaDeSesion(ctx.db, sessionId, personaId);
  const actuales = item.personaIds ?? [];
  const esta = actuales.includes(personaId);
  if ((accion === "sumar") === esta) return { personaIds: actuales };
  const nuevas = accion === "sumar" ? [...actuales, personaId] : actuales.filter((id) => id !== personaId);
  await ctx.db.patch(item._id, { personaIds: nuevas.length === 0 ? undefined : nuevas });
  return { personaIds: nuevas };
}

/** The waiter adds a person to the table's open session. */
export const crear = authMutation({
  args: { mesaId: v.id("tables"), nombre: v.string() },
  permission: "orders.create",
  handler: async (ctx, args) => {
    const sesion = await sesionAbierta(ctx.db, args.mesaId);
    if (sesion === null) throw accessError("CONFLICT", MESAS_MSG.sinSesion);
    return { id: await crearPersona(ctx, sesion._id, args.nombre) };
  },
});

/** A diner adds a person to their session. The session comes from the access token. */
export const crearComensal = publicMutation({
  args: { qrId: v.string(), token: v.string(), nombre: v.string() },
  handler: async (ctx, args) => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    if (r === null) throw accessError("NOT_FOUND");
    return { id: await crearPersona(ctx, r.sesion._id, args.nombre) };
  },
});

/** The waiter assigns an item of the table's open session to zero or more of its people. */
export const asignar = authMutation({
  args: { mesaId: v.id("tables"), itemId: v.id("orderItems"), personaIds: v.array(v.id("sessionPersons")), esperado: v.optional(v.array(v.id("sessionPersons"))) },
  permission: "orders.create",
  handler: async (ctx, args) => {
    const sesion = await sesionAbierta(ctx.db, args.mesaId);
    if (sesion === null) throw accessError("CONFLICT", MESAS_MSG.sinSesion);
    return asignarItem(ctx, sesion._id, args.itemId, args.personaIds, args.esperado);
  },
});

/**
 * A diner claims or shares an item of their session by adding ("sumar") or removing ("quitar") one
 * person; returns the current list. Never replaces the list (no lost updates between phones).
 */
export const asignarComensal = publicMutation({
  args: {
    qrId: v.string(),
    token: v.string(),
    itemId: v.id("orderItems"),
    personaId: v.id("sessionPersons"),
    accion: v.union(v.literal("sumar"), v.literal("quitar")),
  },
  handler: async (ctx, args) => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    if (r === null) throw accessError("NOT_FOUND");
    return ajustarItem(ctx, r.sesion._id, args.itemId, args.personaId, args.accion);
  },
});

/**
 * A diner sets the full list of people of an item at once (the «Pedidos» section: several names = shared, none = «De todos»).
 * Same access and guards as `asignar` of the waiter; `esperado` is the list the phone showed, so a stale tap never overwrites
 * a change made meanwhile by someone else (CONFLICT).
 */
export const asignarComensalConjunto = publicMutation({
  args: {
    qrId: v.string(),
    token: v.string(),
    itemId: v.id("orderItems"),
    personaIds: v.array(v.id("sessionPersons")),
    esperado: v.optional(v.array(v.id("sessionPersons"))),
  },
  handler: async (ctx, args) => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    if (r === null) throw accessError("NOT_FOUND");
    return asignarItem(ctx, r.sesion._id, args.itemId, args.personaIds, args.esperado);
  },
});
