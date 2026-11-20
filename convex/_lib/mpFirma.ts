/**
 * pagos-mercadopago S4 R4: Mercado Pago webhook signature, as the official SDKs check it
 * (sdk-php `WebhookSignatureValidator`, checked 2026-11-20). The `x-signature` header is
 * `ts=<seconds>,v1=<hex>`; `v1` is HMAC-SHA256 with the app's secret over the manifest
 * `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`, omitting the pairs whose value is
 * missing, with `data.id` (query parameter) as received, or lowercased if that fails (L23 d:
 * the sdk-nodejs keeps the case, the sdk-php lowercases it; T8 records which one Mercado Pago uses). No clock tolerance: a replayed
 * notification only triggers an idempotent re-query of the API (R1, R3).
 */
export async function firmaValida(x: {
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string | null;
  secret: string;
}): Promise<boolean> {
  if (x.secret === "") return false;
  const header = limpio(x.xSignature);
  if (header === null) return false;

  let ts: string | null = null;
  let v1: string | null = null;
  for (const parte of header.split(",")) {
    const i = parte.indexOf("=");
    if (i < 0) continue;
    const clave = parte.slice(0, i).trim().toLowerCase();
    const valor = parte.slice(i + 1).trim();
    if (valor === "") continue;
    if (clave === "ts") ts = valor;
    else if (clave === "v1") v1 = valor.toLowerCase();
  }
  if (ts === null || v1 === null || !/^\d+$/.test(ts)) return false;

  const dataId = limpio(x.dataId);
  const requestId = limpio(x.xRequestId);
  const manifiesto = (id: string | null) => {
    const pares: string[] = [];
    if (id !== null) pares.push(`id:${id}`);
    if (requestId !== null) pares.push(`request-id:${requestId}`);
    pares.push(`ts:${ts}`);
    return `${pares.join(";")};`;
  };
  // L23 d: `data.id` as received first (sdk-nodejs), then lowercased (sdk-php). Both need the secret.
  if (igualesConstante(await hmacSha256Hex(x.secret, manifiesto(dataId)), v1)) return true;
  const bajo = dataId === null ? null : dataId.toLowerCase();
  if (bajo === dataId) return false;
  return igualesConstante(await hmacSha256Hex(x.secret, manifiesto(bajo)), v1);
}

function limpio(value: string | null): string | null {
  if (value === null) return null;
  const t = value.trim();
  return t === "" ? null : t;
}

async function hmacSha256Hex(secret: string, mensaje: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const firma = await crypto.subtle.sign("HMAC", key, enc.encode(mensaje));
  return [...new Uint8Array(firma)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Compares in time independent of where the strings differ. */
function igualesConstante(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
