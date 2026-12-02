import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { getConfiguracion } from "./_lib/configuracion";
import { accessError } from "./_lib/errors";
import {
  MENSAJES_RESERVA,
  PERSONAS_MAX,
  PERSONAS_MIN,
  assertTransicion,
  crearReserva,
  getReservas,
  nocheAbierta,
  nocheEntra,
  parseFecha,
  reservaPorToken,
} from "./_lib/reservas";
import { internalRecordMutation, publicMutation, publicQuery } from "./_lib/wrappers";

/**
 * Reservas, public side (docs/features/reservas.md S1 S3 S4 S5 S7, ADR-012). Nobody signs in:
 * the diner books with name and phone and manages the reservation with the unguessable token of
 * its own link. Responses carry only that reservation and whether a group fits the night (never how many tables remain, S13).
 */

const MINUTO_MS = 60_000;

/**
 * Public (S13): the nightly window and whether a group of `personas` fits that date: `entra`. It never says
 * how many tables remain. Closed (outside the days window or already over): `abierta` false, `entra` false.
 */
export const disponibilidad = publicQuery({
  args: { fecha: v.string(), personas: v.number() },
  handler: async (ctx, args) => {
    if (parseFecha(args.fecha) === null) throw accessError("INVALID_INPUT", MENSAJES_RESERVA.fecha);
    if (!Number.isSafeInteger(args.personas) || args.personas < PERSONAS_MIN || args.personas > PERSONAS_MAX) {
      throw accessError("INVALID_INPUT", MENSAJES_RESERVA.personas);
    }
    const now = Date.now();
    const { zonaHoraria } = await getConfiguracion(ctx);
    const cfg = await getReservas(ctx);
    return {
      fecha: args.fecha,
      abierta: nocheAbierta(cfg, args.fecha, zonaHoraria, now),
      desde: cfg.desde,
      hasta: cfg.hasta,
      entra: await nocheEntra(ctx, cfg, args.fecha, args.personas, zonaHoraria, now),
    };
  },
});

/**
 * S1 S3 S5 R2: books a table, `confirmada` right away (L3). All or nothing: without room, nothing
 * is stored and the error lists the nearest nights with room. Returns only the link token.
 */
export const crear = publicMutation({
  args: {
    fecha: v.string(),
    hora: v.string(),
    personas: v.number(),
    nombre: v.string(),
    telefono: v.string(),
    observaciones: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { token } = await crearReserva(ctx, args, { origen: "publico" });
    return { token };
  },
});

/**
 * S4: the diner's own reservation. Never the phone, the token or any other reservation. Unknown or
 * altered token → null ("no encontrada").
 */
export const porToken = publicQuery({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const r = await reservaPorToken(ctx, args.token);
    if (r === null) return null;
    return {
      fecha: r.fecha,
      hora: r.hora,
      inicioEn: r.inicioMs,
      personas: r.personas,
      nombre: r.nombre,
      observaciones: r.observaciones ?? null,
      estado: r.estado,
      cancelable: (r.estado === "pendiente" || r.estado === "confirmada") && Date.now() < r.inicioMs,
    };
  },
});

/** S4 R1: the diner cancels with the link until the chosen time; the cupo is freed. */
export const cancelar = publicMutation({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const r = await reservaPorToken(ctx, args.token);
    if (r === null) throw accessError("NOT_FOUND");
    assertTransicion(r.estado, "cancelada", MENSAJES_RESERVA.noCancelable);
    const now = Date.now();
    if (now >= r.inicioMs) throw accessError("CONFLICT", MENSAJES_RESERVA.yaEmpezoCancelar);
    await ctx.db.patch(r._id, { estado: "cancelada", canceladaEn: now });
    return null;
  },
});

/**
 * S7 R4: runs at the chosen time + tolerancia (scheduled when booking). A still-`confirmada` reservation
 * becomes `no_presentada` and frees its cupo; any other state is left alone (arrival, cancellation).
 * If the tolerance was raised since booking, it waits for the new deadline. Idempotent.
 */
export const vencer = internalRecordMutation({
  table: "reservations",
  handler: async (ctx) => {
    const r = await ctx.db.get(ctx.record._id as Id<"reservations">);
    if (r === null || r.estado !== "confirmada") return null;
    const limite = r.inicioMs + (await getReservas(ctx)).toleranciaMin * MINUTO_MS;
    const now = Date.now();
    if (now < limite) {
      await ctx.scheduler.runAt(limite, internal.reservas.vencer, { recordId: r._id });
      return null;
    }
    assertTransicion(r.estado, "no_presentada");
    await ctx.db.patch(r._id, { estado: "no_presentada", noPresentadaEn: now });
    return null;
  },
});

