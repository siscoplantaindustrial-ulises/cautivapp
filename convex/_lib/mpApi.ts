/**
 * pagos-mercadopago: the only code that talks to the Mercado Pago API. Plain `fetch`, no
 * SDK. Amounts cross this boundary in integer cents; Mercado Pago takes pesos with
 * decimals. Errors never carry the access token.
 */
const API = "https://api.mercadopago.com";

export class MpApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "MpApiError";
  }
}

const pesos = (centavos: number) => centavos / 100;
const centavos = (pesos: number) => Math.round(pesos * 100);

async function llamar(token: string, path: string, init: { method: "GET" | "POST"; idempotencyKey?: string; body?: unknown }) {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  if (init.idempotencyKey !== undefined) headers["X-Idempotency-Key"] = init.idempotencyKey;
  const res = await fetch(`${API}${path}`, {
    method: init.method,
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (!res.ok) throw new MpApiError(`Mercado Pago respondió ${res.status} en ${init.method} ${path.split("?")[0]}`, res.status);
  return (await res.json()) as Record<string, unknown>;
}

function idNumerico(id: string): string {
  if (!/^\d{1,30}$/.test(id)) throw new MpApiError("Id de pago inválido");
  return id;
}

const texto = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : null);

/** S3: a Checkout Pro preference for one attempt. `expiraEn` closes the checkout (S9). */
export async function crearPreferencia(x: {
  token: string;
  idempotencyKey: string;
  externalReference: string;
  titulo: string;
  monto: number;
  backUrl: string;
  expiraEn: number;
}): Promise<{ id: string; checkoutUrl: string }> {
  const r = await llamar(x.token, "/checkout/preferences", {
    method: "POST",
    idempotencyKey: x.idempotencyKey,
    body: {
      items: [{ id: x.externalReference, title: x.titulo, quantity: 1, currency_id: "ARS", unit_price: pesos(x.monto) }],
      external_reference: x.externalReference,
      back_urls: { success: x.backUrl, failure: x.backUrl, pending: x.backUrl },
      auto_return: "approved",
      expires: true,
      expiration_date_to: new Date(x.expiraEn).toISOString(),
    },
  });
  const id = texto(r.id);
  const checkoutUrl = texto(r.init_point);
  if (id === null || checkoutUrl === null) throw new MpApiError("Preferencia sin id o init_point");
  return { id, checkoutUrl };
}

export type MpPago = { id: string; status: string; monto: number; moneda: string; externalReference: string | null };

/** The payment as the API reports it; null when the data is incomplete. */
function aMpPago(r: Record<string, unknown>): MpPago | null {
  const id = texto(r.id);
  const status = texto(r.status);
  const moneda = texto(r.currency_id);
  if (id === null || status === null || moneda === null || typeof r.transaction_amount !== "number") return null;
  return { id, status, monto: centavos(r.transaction_amount), moneda, externalReference: texto(r.external_reference) };
}

/** R1: the payment as the API reports it; the only source that can approve a payment. */
export async function consultarPago(x: { token: string; paymentId: string }): Promise<MpPago> {
  const r = await llamar(x.token, `/v1/payments/${idNumerico(x.paymentId)}`, { method: "GET" });
  const pago = aMpPago(r);
  if (pago === null) throw new MpApiError("Pago con datos incompletos");
  return pago;
}

/**
 * S9: every payment made on one of our `external_reference`s (the expiry asks before it
 * releases an order). One incomplete result fails the whole search: the caller changes nothing.
 */
export async function buscarPagos(x: { token: string; externalReference: string }): Promise<MpPago[]> {
  const r = await llamar(x.token, `/v1/payments/search?external_reference=${encodeURIComponent(x.externalReference)}`, { method: "GET" });
  if (!Array.isArray(r.results)) throw new MpApiError("Búsqueda de pagos sin resultados");
  return r.results.map((item: unknown) => {
    const pago = typeof item === "object" && item !== null ? aMpPago(item as Record<string, unknown>) : null;
    if (pago === null) throw new MpApiError("Pago con datos incompletos");
    return pago;
  });
}

/** S7: refund `monto` cents of a payment (the API refunds in pesos). */
export async function devolver(x: {
  token: string;
  paymentId: string;
  monto: number;
  idempotencyKey: string;
}): Promise<{ id: string; status: string }> {
  const r = await llamar(x.token, `/v1/payments/${idNumerico(x.paymentId)}/refunds`, {
    method: "POST",
    idempotencyKey: x.idempotencyKey,
    body: { amount: pesos(x.monto) },
  });
  const id = texto(r.id);
  const status = texto(r.status);
  if (id === null || status === null) throw new MpApiError("Devolución sin id o estado");
  return { id, status };
}
