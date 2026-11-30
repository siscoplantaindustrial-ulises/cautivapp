import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { encolarAvisoReserva, validSubscription } from "./_lib/avisos";
import { accessError } from "./_lib/errors";
import { assertTransicion, reservaPorToken } from "./_lib/reservas";
import { getConfiguracion } from "./_lib/configuracion";
import { endpointPushPermitido, momentoRecordatorio, personasTexto } from "./_lib/reservasAvisos";
import { internalRecordMutation, publicMutation, publicQuery } from "./_lib/wrappers";

/**
 * Reservas, diner push (docs/features/reservas.md S9, docs/features/avisos.md). Nobody signs in: the
 * link token of the reservation is the only key. A token reaches only its own reservation's device.
 */

const NO_ADMITE = "Esta reserva ya no admite avisos.";

/** The reservation of a token that can still be reminded: active and not started; else the proper error. */
async function reservaAvisable(ctx: Pick<QueryCtx, "db">, token: string) {
  const r = await reservaPorToken(ctx, token);
  if (r === null) throw accessError("NOT_FOUND");
  assertTransicion(r.estado, "cancelada", NO_ADMITE);
  if (Date.now() >= r.inicioMs) throw accessError("CONFLICT", NO_ADMITE);
  return r;
}

const dispositivosDe = (ctx: Pick<QueryCtx, "db">, reservaId: Id<"reservations">) =>
  ctx.db
    .query("reservationPushSubscriptions")
    .withIndex("by_reserva", (q) => q.eq("reservaId", reservaId))
    .collect();

/**
 * Whether this reservation has a reminder device, and when the reminder would go out (`recordatorioEn`,
 * null when it is not possible any more: moment passed, reservation started or not active).
 * Unknown token → nothing else leaks.
 */
export const estado = publicQuery({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const r = await reservaPorToken(ctx, args.token);
    if (r === null) return { activo: false, recordatorioEn: null };
    const { zonaHoraria } = await getConfiguracion(ctx);
    return {
      activo: (await dispositivosDe(ctx, r._id)).length > 0,
      recordatorioEn: r.estado === "confirmada" ? momentoRecordatorio(r, zonaHoraria, Date.now()) : null,
    };
  },
});

/** The diner turns the reminder on: one device per reservation (a new one replaces it). Input is validated and capped. */
export const suscribir = publicMutation({
  args: { token: v.string(), endpoint: v.string(), p256dh: v.string(), auth: v.string() },
  handler: async (ctx, args) => {
    const r = await reservaAvisable(ctx, args.token);
    const sub = validSubscription(args);
    if (!endpointPushPermitido(sub.endpoint)) throw accessError("INVALID_INPUT");
    for (const row of await dispositivosDe(ctx, r._id)) await ctx.db.delete(row._id);
    await ctx.db.insert("reservationPushSubscriptions", { reservaId: r._id, ...sub, creadoEn: Date.now() });
    return null;
  },
});

/** The diner turns the reminder off. `false` when there was none. */
export const desuscribir = publicMutation({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const r = await reservaPorToken(ctx, args.token);
    if (r === null) throw accessError("NOT_FOUND");
    const rows = await dispositivosDe(ctx, r._id);
    for (const row of rows) await ctx.db.delete(row._id);
    return rows.length > 0;
  },
});

/**
 * Runs at 12:00 bar time of the reservation day (scheduled when booking). Sends only when the reservation
 * is still `confirmada` and has a diner device; the queue dedup (`reserva.recordatorio:<id>`) makes it
 * at most once. Idempotent.
 */
export const recordar = internalRecordMutation({
  table: "reservations",
  handler: async (ctx) => {
    const r = await ctx.db.get(ctx.record._id as Id<"reservations">);
    if (r === null || r.estado !== "confirmada") return null;
    await encolarAvisoReserva(
      ctx,
      {
        clave: `reserva.recordatorio:${r._id}`,
        titulo: "Hoy tenés tu reserva",
        cuerpo: `Te esperamos a las ${r.hora} · ${personasTexto(r.personas)}`,
        url: `/reserva/${r.token}`,
      },
      r._id,
    );
    return null;
  },
});
