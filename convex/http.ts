import { httpRouter } from "convex/server";
import { mercadopago } from "./pagosWebhook";
import { evento as llamadorEvento } from "./llamadores";
import { httpImpreso, httpPendientes } from "./impresion";

/**
 * HTTP routes, served at `https://<deployment>.convex.site`. Every handler is a wrapped
 * `webhookAction` (ADR-007 coverage test).
 */
const http = httpRouter();

/** pagos-mercadopago S4: configure this URL in Mercado Pago (Tus integraciones → Webhooks → evento "Order (Mercado Pago)"). */
http.route({ path: "/mercadopago/webhook", method: "POST", handler: mercadopago });
http.route({ path: "/llamador/evento", method: "POST", handler: llamadorEvento });
http.route({ path: "/impresion/pendientes", method: "POST", handler: httpPendientes });
http.route({ path: "/impresion/impreso", method: "POST", handler: httpImpreso });

export default http;
