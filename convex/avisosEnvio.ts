"use node";

import webpush from "web-push";
import { internal } from "./_generated/api";
import { internalRecordAction } from "./_lib/wrappers";

/**
 * Sends one aviso (avisos R3): runs scheduled, outside the mutation that enqueued it.
 * Every provider error becomes a failed attempt, never an exception (R4).
 * Secrets come only from the deployment env: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
 * VAPID_SUBJECT, RESEND_API_KEY; AVISOS_FROM defaults to Resend's sandbox sender.
 */

type PushResult = "ok" | "expired" | "error";
const RESEND_URL = "https://api.resend.com/emails";
const SANDBOX_FROM = "onboarding@resend.dev";

async function sendPush(
  sub: { endpoint: string; p256dh: string; auth: string },
  payload: string,
): Promise<PushResult> {
  try {
    const req = webpush.generateRequestDetails(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      payload,
      {
        TTL: 60 * 60,
        vapidDetails: {
          subject: process.env.VAPID_SUBJECT ?? "",
          publicKey: process.env.VAPID_PUBLIC_KEY ?? "",
          privateKey: process.env.VAPID_PRIVATE_KEY ?? "",
        },
      },
    );
    const res = await fetch(req.endpoint, {
      method: req.method,
      headers: req.headers as Record<string, string>,
      body: req.body === null ? undefined : new Uint8Array(req.body),
    });
    if (res.ok) return "ok";
    return res.status === 404 || res.status === 410 ? "expired" : "error";
  } catch {
    return "error";
  }
}

async function sendEmail(to: string, subject: string, text: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  try {
    const res = await fetch(RESEND_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.AVISOS_FROM || SANDBOX_FROM, to: [to], subject, text }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export const enviar = internalRecordAction({
  table: "notificationDeliveries",
  handler: async (ctx, { recordId }) => {
    const d = await ctx.runQuery(internal.avisosEntregas.destino, { recordId });
    if (d.estado !== "pendiente") return;
    const ref = { recordId };

    if (d.canal === "email") {
      const ok = d.email !== null && (await sendEmail(d.email, d.titulo, d.cuerpo));
      await ctx.runMutation(ok ? internal.avisosEntregas.marcarEnviado : internal.avisosEntregas.marcarFallo, ref);
      return;
    }

    const payload = JSON.stringify({ titulo: d.titulo, cuerpo: d.cuerpo, url: d.url });
    let delivered = false;
    let failed = false;
    for (const sub of d.subs) {
      const result = await sendPush(sub, payload);
      if (result === "ok") delivered = true;
      else if (result === "error") failed = true;
      else {
        try {
          await ctx.runMutation(internal.avisosEntregas.vencerSuscripcion, { recordId: sub.id });
        } catch {
          // Already deleted (unsubscribed meanwhile): nothing left to expire.
        }
      }
    }
    const next = delivered
      ? internal.avisosEntregas.marcarEnviado
      : failed
        ? internal.avisosEntregas.marcarFallo
        : internal.avisosEntregas.pasarAEmail;
    await ctx.runMutation(next, ref);
  },
});
