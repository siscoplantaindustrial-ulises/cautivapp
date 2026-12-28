import { getAccessMarker, isAccessWrapped, isIdentityLevel } from "../_lib/marker";

export type ModuleLoader = () => Promise<Record<string, unknown>>;
export type ModuleMap = Record<string, ModuleLoader>;

/** The only registered functions allowed outside the access wrappers. */
export const UNWRAPPED_ALLOWED = ["health:ping"];

/**
 * Identity-level functions (resolve identity themselves): exact list, ADR-007.
 * `customers:requestDeletion` is here because it must answer for any authenticated
 * caller, with or without a `users` row (a missing row must never read as "not staff").
 */
export const IDENTITY_LEVEL = [
  "_lib/resolve:resolveForAction",
  "_lib/resolve:resolveRecordForAction",
  "bootstrap:bootstrapOwner",
  "conciliacion:conciliar",
  "customers:requestDeletion",
  "takeawayPanel:marcarRevision",
  "users:ensureUser",
];

/** Functions declared with the "member" permission marker: exact list. */
export const MEMBER_LEVEL = [
  "users:me",
  // panel-contadores S3: any member; each tab's counter is returned only with that tab's permission.
  "panel:contadores",
];

type Flagged = {
  isQuery?: boolean;
  isMutation?: boolean;
  isAction?: boolean;
  isHttp?: boolean;
};

/** A Convex registered function: object/function carrying the registration flags. */
export function isRegistered(value: unknown): value is Flagged {
  if (typeof value !== "function" && (typeof value !== "object" || value === null)) return false;
  const f = value as Flagged;
  return Boolean(f.isQuery || f.isMutation || f.isAction || f.isHttp);
}

/** `/convex/staff.ts` (or `../staff.ts`) -> `staff` */
export const moduleName = (path: string) =>
  path.replace(/^(\.\.\/|\/convex\/)/, "").replace(/\.[^.]+$/, "");

export async function scan(modules: ModuleMap) {
  const registered: { name: string; value: unknown }[] = [];
  for (const [path, load] of Object.entries(modules)) {
    const mod = await load();
    for (const [exportName, value] of Object.entries(mod)) {
      if (isRegistered(value)) registered.push({ name: `${moduleName(path)}:${exportName}`, value });
    }
  }
  return registered;
}

/** Every registered function that is neither wrapped, listed identity-level nor allowed. */
export async function findUnwrapped(modules: ModuleMap) {
  const bad: string[] = [];
  for (const { name, value } of await scan(modules)) {
    if (isAccessWrapped(value)) continue;
    if (isIdentityLevel(value) && IDENTITY_LEVEL.includes(name)) continue;
    if (UNWRAPPED_ALLOWED.includes(name)) continue;
    bad.push(name);
  }
  return bad.sort();
}

export { getAccessMarker };

/**
 * Customer-level wrappers (a customer is not staff): `"user"` = any signed-in user,
 * `"customer"` = registered, non-anonymized customer. Exact lists; they act only on
 * the caller's own data (no id argument) and never read membership or permissions.
 */
export const USER_LEVEL = [
  "avisos:desuscribirPush",
  "avisos:guardarPreferencias",
  "avisos:preferencias",
  "avisos:suscribirPush",
  "customers:me",
  "customers:register",
];
export const CUSTOMER_LEVEL = [
  "customers:update",
  "recibos:misRecibos",
  "viandas:cancelar",
  "viandas:misPedidos",
  "viandas:pagarEnElLocal",
  "viandas:pagarOnline",
  "viandas:pedir",
];
/**
 * The only id arguments a customer-level function may take: references to public catalog
 * rows anyone can list (`viandas:menus`), never to a person's data. Exact map: function
 * -> argument -> table; the argument must be exactly `v.id(table)`.
 */
export const CATALOG_ID_ARGS: Record<string, Record<string, string>> = {
  "viandas:pedir": { platoId: "viandaPlatos" },
};
/** Public functions (publicQuery, marker "none"): exact list, public data only. */
export const PUBLIC_LEVEL = [
  "cartaPublica:carta",
  "cartaPublica:plato",
  "cartaPublica:precio",
  "customers:currentPolicy",
  "pagosOnline:disponible",
  // reservas: availability and the diner's own reservation, read with its token only.
  "reservas:disponibilidad",
  "reservas:porToken",
  // reservas avisos: whether the diner's own reservation has a reminder push, read with its token only.
  "reservasAvisos:estado",
  "takeaway:estado",
  "takeaway:seguimiento",
  "recibos:deCuentaMesa",
  "recibos:deMiPagoMesa",
  "recibos:misDeMesa",
  "recibos:porToken",
  "viandas:menus",
  // promos S12: today's promos for the diner's Hoy screen, public fields only.
  "promosPublicas:vigentes",
  // mesas-y-sesiones: the QR landing and the diner's session, read with a valid access only (R8).
  "mesas:porQr",
  "mesas:sesion",
  "mesas:cuenta",
  "mesas:estadoAcceso",
  // llamar-mozo: the diner reads the session's calls with a valid access only.
  "llamados:propios",
  // pago-en-mesa: the diner's quote and payment state, read with a valid access only.
  "pagosMesa:cotizar",
  "pagosMesa:estado",
  // pago-en-mesa T2: the diner reads one of its payments (state and checkout), with a valid access only.
  "pagosMesa:pago",
];
/**
 * Public mutations (publicMutation, marker "none"): exact list. Anyone can call them, so
 * each validates every input itself and returns only what the caller created.
 */
export const PUBLIC_MUTATIONS = [
  // quejas y reseñas: anonymous text, length-checked and limited for the whole bar.
  "opiniones:enviar",
  // reservas: booking without an account and cancelling with the link token.
  "reservas:crear",
  "reservas:cancelar",
  // reservas avisos: the diner turns the reminder push on or off with the link token.
  "reservasAvisos:suscribir",
  "reservasAvisos:desuscribir",
  "mesas:solicitar",
  // llamar-mozo: guarded by the diner access token (sesionDelAcceso).
  "llamados:crear",
  "llamados:cancelar",
  // pago-en-mesa: the diner fixes the equal-parts split, guarded by the access token.
  "pagosMesa:dividir",
  // pago-en-mesa T2: the diner starts a Mercado Pago payment of the table, guarded by the access token.
  "pagosMesa:pagar",
  // pago-en-mesa T7 (S15 S17): the diner asks to pay with efectivo / tarjeta and cancels its own request, guarded by the access token.
  "pagosMesa:pedirPago",
  "pagosMesa:cancelarMiPedido",
  // pago-en-mesa T10 (S19): the diner cancels its own pending Mercado Pago payment, guarded by the access token.
  "pagosMesa:cancelarMiPagoMp",
  // pago-por-items T1: the diner adds people to the table and assigns items, guarded by the access token.
  "personas:crearComensal",
  "personas:asignarComensal",
  // pago-por-items: the diner sets the full list of people of an item («Pedidos»), guarded by the same access token.
  "personas:asignarComensalConjunto",
  "takeaway:cancelarPorCliente",
  "takeaway:confirmar",
  "takeaway:pagarEnElLocal",
  "takeaway:pagarOnline",
];
/**
 * Webhook functions (webhookAction, internalWebhookMutation; marker "none"): exact list.
 * They authenticate the provider by signature and only record the delivery.
 */
export const WEBHOOKS = [
  "conciliacion:aplicarConsulta",
  "conciliacion:posponer",
  "devoluciones:aprobada",
  "devoluciones:fallida",
  "devoluciones:rechazada",
  "pagosOnline:aplicarVencimiento",
  "pagosOnline:cancelacionAplicada",
  "pagosOnline:preferenciaCreada",
  "pagosOnline:preferenciaFallida",
  "pagosProceso:aplicar",
  "pagosProceso:fallar",
  "pagosWebhook:mercadopago",
  "pagosWebhook:registrar",
  "impresion:confirmar",
  "impresion:httpImpreso",
  "impresion:httpPendientes",
  "impresion:pendientes",
  "llamadores:evento",
  "llamadores:registrarEvento",
];
