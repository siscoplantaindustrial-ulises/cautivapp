import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { getConfiguracion } from "./_lib/configuracion";
import { accessError } from "./_lib/errors";
import {
  MENSAJES_RESERVA,
  assertTransicion,
  crearReserva,
  diasEntre,
  franjasConLugar,
  getReservas,
  hoy,
  parseFecha,
  reservaPorToken,
} from "./_lib/reservas";
import { internalRecordMutation, publicMutation, publicQuery } from "./_lib/wrappers";

/**
 * Reservas, public side (docs/features/reservas.md S1 S3 S4 S5 S7, ADR-012). Nobody signs in:
 * the diner books with name and phone and manages the reservation with the unguessable token of
 * its own link. Responses carry only that reservation and the free places of the franjas.
 */

const MINUTO_MS = 60_000;

/** Public: the franjas of a date that still have room (and have not started). Out of the window: none. */
export const disponibilidad = publicQuery({
  args: { fecha: v.string() },
  handler: async (ctx, args) => {
    if (parseFecha(args.fecha) === null) throw accessError("INVALID_INPUT", MENSAJES_RESERVA.fecha);
    const now = Date.now();
    const { zonaHoraria } = await getConfiguracion(ctx);
    const cfg = await getReservas(ctx);
    const dias = diasEntre(hoy(now, zonaHoraria), args.fecha);
    if (dias < 0 || dias > cfg.ventanaDias) return { fecha: args.fecha, franjas: [] };
    const franjas = (await franjasConLugar(ctx, cfg, args.fecha, zonaHoraria, now))
      .filter((f) => f.libre > 0)
      .map(({ hora, libre }) => ({ hora, libre }));
    return { fecha: args.fecha, franjas };
  },
});

/**
 * S1 S3 S5 R2: books a table, `confirmada` right away (L3). All or nothing: without room, nothing
 * is stored and the error lists the nearest franjas with room. Returns only the link token.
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

/** S4 R1: the diner cancels with the link until the franja starts; the cupo is freed. */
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
 * S7 R4: runs at franja start + tolerancia (scheduled when booking). A still-`confirmada` reservation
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

