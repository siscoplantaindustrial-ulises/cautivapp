import { httpRouter } from "convex/server";
import { mercadopago } from "./pagosWebhook";

/**
 * HTTP routes, served at `https://<deployment>.convex.site`. Every handler is a wrapped
 * `webhookAction` (ADR-007 coverage test).
 */
const http = httpRouter();

/** pagos-mercadopago S4: configure this URL in Mercado Pago (Tus integraciones → Webhooks → evento "Order (Mercado Pago)"). */
http.route({ path: "/mercadopago/webhook", method: "POST", handler: mercadopago });

export default http;
