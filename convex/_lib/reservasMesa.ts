import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { audit } from "./audit";
import { getConfiguracion } from "./configuracion";
import { accessError } from "./errors";
import { MESAS_MSG } from "./mesas";
import { assertTransicion, getReservas, hoy, resumenReserva } from "./reservas";
import type { AuthMutationCtx } from "./wrappers";

/**
 * reservas T5 (S6 S10): the link between a reservation and a table session, and the anfitrión
 * benefit that needs it. One reservation links at most one session (`tableSessions.reservaId`,
 * index `by_reserva`); linking is the party's arrival, so the reservation moves to `finalizada`.
 */

/** S10: the host benefit needs 5 or more presentes (descuentos-puntuales R6). */
export const PRESENTES_MIN = 5;
const MINUTO_MS = 60_000;

export const RESERVAS_MESA_MSG = {
  yaAsociada: "Esa reserva ya está asociada a una mesa.",
  otroDia: "Esa reserva no es de hoy.",
  noConfirmada: "Solo se puede asociar una reserva confirmada.",
  mesaConReserva: "La mesa ya tiene una reserva asociada.",
  sinReserva: "La mesa no tiene una reserva asociada.",
  quitarAnfitrion: "No se puede quitar la reserva: ya se aplicó el beneficio del anfitrión.",
  presentes: `El beneficio del anfitrión necesita ${PRESENTES_MIN} o más presentes.`,
  anfitrionAplicado: "El beneficio del anfitrión ya se aplicó en esta mesa.",
  sinItems: "Marcá al menos un ítem del anfitrión.",
} as const;

/** The host discounts that count today (`aplicado`): a voided one leaves the benefit available again. */
export async function descuentosAnfitrion(db: DatabaseReader, sessionId: Id<"tableSessions">) {
  const todos = await db.query("discounts").withIndex("by_session", (q) => q.eq("sessionId", sessionId)).collect();
  return todos.filter((d) => d.origen === "anfitrion" && d.estado === "aplicado");
}

/** Today's `confirmada` reservations (bar time) that no session is linked to, by hour. */
export async function reservasLibresDeHoy(db: DatabaseReader, ahora: number) {
  const { zonaHoraria } = await getConfiguracion({ db });
  const delDia = await db
    .query("reservations")
    .withIndex("by_fecha_hora", (q) => q.eq("fecha", hoy(ahora, zonaHoraria)))
    .collect();
  const libres: Doc<"reservations">[] = [];
  for (const r of delDia.sort((a, b) => (a.hora < b.hora ? -1 : a.hora > b.hora ? 1 : a._creationTime - b._creationTime))) {
    if (r.estado === "confirmada" && (await sesionDeReserva(db, r._id)) === null) libres.push(r);
  }
  return libres;
}

/** The session (any state) a reservation is linked to, if any. */
export function sesionDeReserva(db: DatabaseReader, reservationId: Id<"reservations">) {
  return db
    .query("tableSessions")
    .withIndex("by_reserva", (q) => q.eq("reservaId", reservationId))
    .first();
}

/**
 * S6: links `reservationId` to the open session and moves the reservation to `finalizada` (arrival),
 * through the same transition rules as the panel's "Marcar llegada". Everything is checked before any
 * write. Both changes are audited (`tables.linkReservation` on the session, `reservations.arrive`).
 */
export async function asociarReserva(ctx: AuthMutationCtx, sessionId: Id<"tableSessions">, reservationId: Id<"reservations">) {
  const sesion = await ctx.db.get(sessionId);
  if (sesion === null) throw accessError("NOT_FOUND");
  if (sesion.estado !== "abierta") throw accessError("INVALID_TRANSITION", MESAS_MSG.cerrada);
  if (sesion.reservaId !== undefined) throw accessError("CONFLICT", RESERVAS_MESA_MSG.mesaConReserva);
  const reserva = await ctx.db.get(reservationId);
  if (reserva === null) throw accessError("NOT_FOUND");
  if ((await sesionDeReserva(ctx.db, reserva._id)) !== null) throw accessError("CONFLICT", RESERVAS_MESA_MSG.yaAsociada);
  const ahora = Date.now();
  const { zonaHoraria } = await getConfiguracion(ctx);
  if (reserva.fecha !== hoy(ahora, zonaHoraria)) throw accessError("CONFLICT", RESERVAS_MESA_MSG.otroDia);
  assertTransicion(reserva.estado, "finalizada", RESERVAS_MESA_MSG.noConfirmada);

  await ctx.db.patch(reserva._id, { estado: "finalizada", llegadaEn: ahora });
  await ctx.db.patch(sesion._id, { reservaId: reserva._id });
  await audit(ctx, {
    accion: "reservations.arrive",
    entidad: "reservations",
    id: reserva._id,
    antes: resumenReserva(reserva),
    despues: resumenReserva((await ctx.db.get(reserva._id))!),
  });
  await audit(ctx, {
    accion: "tables.linkReservation",
    entidad: "tableSessions",
    id: sesion._id,
    antes: { reservaId: null },
    despues: { reservaId: reserva._id },
  });
}

/**
 * S6: takes the reservation off an open session, as long as no host discount is applied to it (a voided
 * one does not count). It undoes the link: the reservation goes back to `confirmada` (the party had not
 * really arrived) and its automatic no-show is scheduled again, so a wrong pick does not leave the real
 * reservation hanging; if its chosen time already passed the tolerance it becomes `no_presentada` right away.
 * This is the only way back from `finalizada` and only for a reservation that this link finalized.
 */
export async function desasociarReserva(ctx: AuthMutationCtx, sessionId: Id<"tableSessions">) {
  const sesion = await ctx.db.get(sessionId);
  if (sesion === null) throw accessError("NOT_FOUND");
  if (sesion.estado !== "abierta") throw accessError("INVALID_TRANSITION", MESAS_MSG.cerrada);
  if (sesion.reservaId === undefined) throw accessError("CONFLICT", RESERVAS_MESA_MSG.sinReserva);
  if ((await descuentosAnfitrion(ctx.db, sesion._id)).length > 0) throw accessError("CONFLICT", RESERVAS_MESA_MSG.quitarAnfitrion);
  const reserva = await ctx.db.get(sesion.reservaId);
  await ctx.db.patch(sesion._id, { reservaId: undefined });
  if (reserva !== null && reserva.estado === "finalizada") {
    await ctx.db.patch(reserva._id, { estado: "confirmada", llegadaEn: undefined });
    const limite = reserva.inicioMs + (await getReservas(ctx)).toleranciaMin * MINUTO_MS;
    await ctx.scheduler.runAt(Math.max(limite, Date.now()), internal.reservas.vencer, { recordId: reserva._id });
  }
  await audit(ctx, {
    accion: "tables.unlinkReservation",
    entidad: "tableSessions",
    id: sesion._id,
    antes: { reservaId: sesion.reservaId },
    despues: { reservaId: null },
  });
}

/** What the waiter's screens show of a linked reservation: never the phone (S6). */
export const vistaReservaDeMesa = (r: Doc<"reservations">) => ({ nombre: r.nombre, personas: r.personas, hora: r.hora });

/** The `reserva` field of a session in the waiter's table list: absent without a link; `puedeQuitar` while no host discount applies. */
export async function reservaDeMesa(db: DatabaseReader, sesion: Doc<"tableSessions">) {
  const reserva = sesion.reservaId === undefined ? null : await db.get(sesion.reservaId);
  if (reserva === null) return {};
  return { reserva: { ...vistaReservaDeMesa(reserva), puedeQuitar: (await descuentosAnfitrion(db, sesion._id)).length === 0 } };
}
