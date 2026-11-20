import { v } from "convex/values";
import { internal } from "./_generated/api";
import { firmaValida } from "./_lib/mpFirma";
import { TIPOS_ORDEN } from "./_lib/pagosProceso";
import { internalWebhookMutation, webhookAction } from "./_lib/wrappers";

/** Stored payload cap: enough for a notification, bounded for forged floods. */
const PAYLOAD_MAX = 4000;
/** Header and query values stored per delivery are capped too (unsigned calls are recorded). */
const CAMPO_MAX = 200;
const corto = (s: string | null) => (s === null ? undefined : s.slice(0, CAMPO_MAX));

/**
 * pagos-mercadopago S4: `POST /mercadopago/webhook` (convex/http.ts). Checks the signature
 * (R4), records the delivery in `webhookEvents` either way, and answers fast: 200 when
 * signed, 401 (empty body, no reason) otherwise. Nothing here trusts the payload; the
 * processor re-reads the order from the API (R1). Event: "Order (Mercado Pago)", `type=order`.
 */
export const mercadopago = webhookAction(async (ctx, request) => {
  const url = new URL(request.url);
  const dataId = url.searchParams.get("data.id");
  const tipo = url.searchParams.get("type") ?? url.searchParams.get("topic");
  const requestId = request.headers.get("x-request-id");
  const firma = await firmaValida({
    xSignature: request.headers.get("x-signature"),
    xRequestId: requestId,
    dataId,
    secret: process.env.MP_WEBHOOK_SECRET ?? "",
  });
  const payload = (await request.text()).slice(0, PAYLOAD_MAX);
  await ctx.runMutation(internal.pagosWebhook.registrar, {
    requestId: corto(requestId),
    tipo: corto(tipo),
    recursoId: corto(dataId),
    firmaValida: firma,
    payload,
  });
  return new Response(null, { status: firma ? 200 : 401 });
});

/** S4 R4: the ledger row of one delivery. Invalid signature: `rechazado`, never processed. */
export const registrar = internalWebhookMutation({
  args: {
    requestId: v.optional(v.string()),
    tipo: v.optional(v.string()),
    recursoId: v.optional(v.string()),
    firmaValida: v.boolean(),
    payload: v.string(),
  },
  handler: async (ctx, args) => {
    const estado = !args.firmaValida
      ? "rechazado"
      : args.tipo !== undefined && TIPOS_ORDEN.includes(args.tipo) && args.recursoId !== undefined
        ? "recibido"
        : "ignorado";
    const id = await ctx.db.insert("webhookEvents", {
      proveedor: "mercadopago",
      requestId: args.requestId,
      tipo: args.tipo,
      recursoId: args.recursoId,
      firmaValida: args.firmaValida,
      payload: args.payload,
      estado,
      intentos: 0,
      recibidoEn: Date.now(),
    });
    // L8 / L23 d: only a verified delivery of the Orders event is processed (R4).
    if (estado === "recibido") await ctx.scheduler.runAfter(0, internal.pagosProceso.procesar, { recordId: id });
  },
});
