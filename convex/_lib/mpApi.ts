/**
 * pagos-mercadopago: the only code that talks to the Mercado Pago API (Orders API, L21-L23).
 * Plain `fetch`, no SDK. Amounts cross this boundary in integer cents; Mercado Pago takes
 * decimal strings ("1234.50"), converted exactly (no floats). Errors never carry the access token.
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

/** Integer cents → decimal string with two decimals ("1234.50"). */
export function centavosADecimal(centavos: number): string {
  if (!Number.isSafeInteger(centavos) || centavos < 0) throw new MpApiError("Monto inválido");
  const entero = Math.floor(centavos / 100);
  const resto = centavos % 100;
  return `${entero}.${String(resto).padStart(2, "0")}`;
}

/** Decimal string (`^\d+(\.\d{1,2})?$`) → integer cents; anything else throws. */
export function decimalACentavos(valor: string): number {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(valor);
  if (m === null) throw new MpApiError("Monto con formato inválido");
  const centavos = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  if (!Number.isSafeInteger(centavos)) throw new MpApiError("Monto con formato inválido");
  return centavos;
}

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

function idDeOrden(id: string): string {
  if (!/^[A-Za-z0-9]{1,64}$/.test(id)) throw new MpApiError("Id de orden inválido");
  return id;
}

const texto = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : null);
const objeto = (v: unknown): Record<string, unknown> | null => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** ISO 8601 duration for the order's own expiration: whole minutes when possible. */
function duracionIso(ms: number): string {
  if (!Number.isSafeInteger(ms) || ms <= 0) throw new MpApiError("Duración inválida");
  return ms % 60_000 === 0 ? `PT${ms / 60_000}M` : `PT${Math.ceil(ms / 1000)}S`;
}

/** S3: a Checkout Pro order (Orders API) for one attempt; it expires on its own after `duracionMs` (S9). */
export async function crearOrden(x: {
  token: string;
  idempotencyKey: string;
  externalReference: string;
  titulo: string;
  monto: number;
  backUrl: string;
  duracionMs: number;
}): Promise<{ id: string; checkoutUrl: string }> {
  const total = centavosADecimal(x.monto);
  const r = await llamar(x.token, "/v1/orders", {
    method: "POST",
    idempotencyKey: x.idempotencyKey,
    body: {
      type: "online",
      processing_mode: "manual",
      total_amount: total,
      external_reference: x.externalReference,
      expiration_time: duracionIso(x.duracionMs),
      items: [{ title: x.titulo, unit_price: total, quantity: 1 }],
      config: {
        online: { success_url: x.backUrl, failure_url: x.backUrl, pending_url: x.backUrl, auto_return: "approved" },
      },
    },
  });
  const id = texto(r.id);
  const checkoutUrl = texto(r.checkout_url);
  if (id === null || checkoutUrl === null) throw new MpApiError("Orden sin id o checkout_url");
  return { id, checkoutUrl };
}

/** An order as the API reports it; `transaccionId` is the `PAY…` transaction that carries the money. */
export type MpOrden = {
  id: string;
  status: string;
  statusDetail: string | null;
  monto: number;
  moneda: string;
  externalReference: string | null;
  transaccionId: string | null;
};

/** R1: the order as the API reports it; the only source that can approve a payment. */
export async function consultarOrden(x: { token: string; orderId: string }): Promise<MpOrden> {
  const r = await llamar(x.token, `/v1/orders/${idDeOrden(x.orderId)}`, { method: "GET" });
  const id = texto(r.id);
  const status = texto(r.status);
  const moneda = texto(r.currency);
  if (id === null || status === null || moneda === null || typeof r.total_amount !== "string") {
    throw new MpApiError("Orden con datos incompletos");
  }
  const pagos = Array.isArray(r.transactions && objeto(r.transactions)?.payments) ? (objeto(r.transactions)!.payments as unknown[]) : [];
  const transacciones = pagos.flatMap((p) => {
    const o = objeto(p);
    const pid = o === null ? null : texto(o.id);
    return o === null || pid === null ? [] : [{ id: pid, status: texto(o.status) }];
  });
  const transaccion = transacciones.find((t) => t.status === "processed") ?? transacciones[0];
  return {
    id,
    status,
    statusDetail: texto(r.status_detail),
    monto: decimalACentavos(r.total_amount),
    moneda,
    externalReference: texto(r.external_reference),
    transaccionId: transaccion?.id ?? null,
  };
}

/**
 * pago-en-mesa T10 (S19): cancels an order that was not paid yet (`POST /v1/orders/{id}/cancel`, no body,
 * idempotent by key). Mercado Pago answers an error when the order is no longer cancellable (already
 * processed): the caller must then read the real state with `consultarOrden`, never assume it was cancelled.
 * The body of a success is not trusted either: the caller reads the order again.
 */
export async function cancelarOrden(x: { token: string; orderId: string; idempotencyKey: string }): Promise<void> {
  await llamar(x.token, `/v1/orders/${idDeOrden(x.orderId)}/cancel`, { method: "POST", idempotencyKey: x.idempotencyKey });
}

/**
 * S7: refunds an order. Without `transaccion` the whole order is refunded (empty body); with
 * it, `monto` cents of that transaction. Returns the refund id when the API names one.
 */
export async function devolverOrden(x: {
  token: string;
  orderId: string;
  idempotencyKey: string;
  transaccion?: { id: string; monto: number };
}): Promise<{ id: string; status: string }> {
  const body = x.transaccion === undefined ? undefined : { transactions: [{ id: x.transaccion.id, amount: centavosADecimal(x.transaccion.monto) }] };
  const r = await llamar(x.token, `/v1/orders/${idDeOrden(x.orderId)}/refund`, {
    method: "POST",
    idempotencyKey: x.idempotencyKey,
    body,
  });
  const ordenId = texto(r.id);
  const status = texto(r.status);
  if (ordenId === null || status === null) throw new MpApiError("Devolución sin id o estado");
  const reembolsos = objeto(r.transactions)?.refunds;
  const ultimo = Array.isArray(reembolsos) ? objeto(reembolsos[reembolsos.length - 1]) : null;
  return { id: (ultimo === null ? null : texto(ultimo.id)) ?? ordenId, status };
}
