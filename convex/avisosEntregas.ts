import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
  MAX_INTENTOS,
  backoffMs,
  subscriptionsOf,
} from "./_lib/avisos";
import { internalRecordMutation, internalRecordQuery } from "./_lib/wrappers";

/**
 * Delivery state machine (avisos §8): `pendiente` → `enviado` or `fallido`.
 * Record processors for `avisosEnvio:enviar`; only the record id comes in.
 */

const delivery = (record: unknown) => record as Doc<"notificationDeliveries">;

/** What the send action needs: the aviso and its current targets. */
export const destino = internalRecordQuery({
  table: "notificationDeliveries",
  handler: async (ctx) => {
    const d = delivery(ctx.record);
    const subs = await subscriptionsOf(ctx, d.userId);
    return {
      estado: d.estado,
      titulo: d.titulo,
      cuerpo: d.cuerpo,
      url: d.url ?? null,
      subs: subs.map((s) => ({ id: s._id, endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth })),
    };
  },
});

export const marcarEnviado = internalRecordMutation({
  table: "notificationDeliveries",
  handler: async (ctx) => {
    const d = delivery(ctx.record);
    if (d.estado !== "pendiente") return;
    await ctx.db.patch(d._id, { estado: "enviado", intentos: d.intentos + 1, actualizadoEn: Date.now() });
  },
});

/** A failed attempt: retry with backoff until the first attempt plus 3 retries are spent. */
export const marcarFallo = internalRecordMutation({
  table: "notificationDeliveries",
  handler: async (ctx) => {
    const d = delivery(ctx.record);
    if (d.estado !== "pendiente") return;
    const intentos = d.intentos + 1;
    const estado = intentos >= MAX_INTENTOS ? "fallido" : "pendiente";
    await ctx.db.patch(d._id, { estado, intentos, actualizadoEn: Date.now() });
    if (estado === "pendiente") {
      await ctx.scheduler.runAfter(backoffMs(intentos), internal.avisosEnvio.enviar, { recordId: d._id });
    }
  },
});

/** §9: every device expired (nothing left to try): fallido without retries. */
export const marcarVencido = internalRecordMutation({
  table: "notificationDeliveries",
  handler: async (ctx) => {
    const d = delivery(ctx.record);
    if (d.estado !== "pendiente") return;
    await ctx.db.patch(d._id, { estado: "fallido", intentos: d.intentos + 1, actualizadoEn: Date.now() });
  },
});

/** §9: an expired subscription (404/410 from the push service) is deleted. */
export const vencerSuscripcion = internalRecordMutation({
  table: "pushSubscriptions",
  handler: async (ctx) => {
    await ctx.db.delete(ctx.record._id as Doc<"pushSubscriptions">["_id"]);
  },
});
