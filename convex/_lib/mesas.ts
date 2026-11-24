import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { pedidoCobrado } from "./cobros";

/** mesas-y-sesiones: codes, tokens and limits of table sessions (ADR-003). */

export const INTENTOS_POR_SESION = 5;
export const BLOQUEO_MS = 10 * 60_000;
export const INTENTOS_POR_DISPOSITIVO = 10;
export const VENTANA_DISPOSITIVO_MS = 10 * 60_000;
export const COMENSALES_MAX = 50;

export const MESAS_MSG = {
  comensales: `La cantidad de comensales tiene que ser un entero entre 1 y ${COMENSALES_MAX}.`,
  inactiva: "La mesa no está activa.",
  yaAbierta: "La mesa ya está abierta.",
  abierta: "La mesa está abierta.",
  cerrada: "La mesa ya está cerrada.",
  saldo: "La mesa tiene saldo pendiente: indicá el motivo para cerrarla.",
  accesoInactivo: "Ese acceso ya no está activo.",
  codigoFormato: "El código tiene 6 números.",
  sinSesion: "La mesa no está abierta.",
  bloqueada: "Pedile el código al mozo",
  incorrecto: (quedan: number) =>
    `Código incorrecto, te ${quedan === 1 ? "queda 1 intento" : `quedan ${quedan} intentos`}`,
} as const;

const CODIGO = /^\d{6}$/;
const QR_ID = /^[0-9a-f]{32}$/;
const TOKEN = /^[0-9a-f]{64}$/;
const DISPOSITIVO = /^[A-Za-z0-9_-]{16,64}$/;

export const esCodigo = (s: string) => CODIGO.test(s);
export const esQrId = (s: string) => QR_ID.test(s);
export const esToken = (s: string) => TOKEN.test(s);
export const esDispositivo = (s: string) => DISPOSITIVO.test(s);

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function aleatorioHex(bytes: number): string {
  return hex(crypto.getRandomValues(new Uint8Array(bytes)));
}

/** R2: uniform 6-digit code (rejection sampling, no modulo bias). */
export function nuevoCodigo(): string {
  const limite = 4_294_000_000; // largest multiple of 1e6 below 2^32
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limite) return String(buf[0] % 1_000_000).padStart(6, "0");
  }
}

export async function sha256Hex(texto: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return hex(new Uint8Array(digest));
}

/** R2: a fresh code with its salt and hash; only the hash and salt are stored. */
export async function codigoNuevo() {
  const codigo = nuevoCodigo();
  const codigoSal = aleatorioHex(16);
  return { codigo, codigoSal, codigoHash: await sha256Hex(codigoSal + codigo) };
}

/** Constant-time comparison of two hex digests. */
export function mismoHash(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function mesaPorQr(db: DatabaseReader, qrId: string) {
  return db
    .query("tables")
    .withIndex("by_qr", (q) => q.eq("qrId", qrId))
    .first();
}

/** R9: the only open session of a table, if any. */
export function sesionAbierta(db: DatabaseReader, tableId: Id<"tables">) {
  return db
    .query("tableSessions")
    .withIndex("by_table_estado", (q) => q.eq("tableId", tableId).eq("estado", "abierta"))
    .first();
}

export function accesosDe(db: DatabaseReader, sessionId: Id<"tableSessions">) {
  return db
    .query("tableAccesses")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
    .collect();
}

/** R10: an order of the session that is neither cancelled nor collected. */
export async function tieneSaldoPendiente(db: DatabaseReader, sessionId: Id<"tableSessions">): Promise<boolean> {
  const pedidos = await db
    .query("orders")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
    .collect();
  for (const p of pedidos) {
    if (p.estado !== "cancelado" && !(await pedidoCobrado({ db }, p))) return true;
  }
  return false;
}

/** What audit rows keep of a session: never the code hash or its salt. */
export function sesionAuditable(s: Doc<"tableSessions">) {
  return {
    tableId: s.tableId,
    estado: s.estado,
    comensales: s.comensales,
    abiertaPor: s.abiertaPor,
    abiertaEn: s.abiertaEn,
    cerradaPor: s.cerradaPor ?? null,
    cerradaEn: s.cerradaEn ?? null,
  };
}

/** R8: the open session a diner token gives access to, for this table only; else null. */
export async function sesionDelAcceso(db: DatabaseReader, qrId: string, token: string) {
  if (!esQrId(qrId) || !esToken(token)) return null;
  const mesa = await mesaPorQr(db, qrId);
  if (mesa === null || !mesa.activa) return null;
  const tokenHash = await sha256Hex(token);
  const acceso = await db
    .query("tableAccesses")
    .withIndex("by_token_hash", (q) => q.eq("tokenHash", tokenHash))
    .first();
  if (acceso === null || acceso.estado !== "activo") return null;
  const sesion = await db.get(acceso.sessionId);
  if (sesion === null || sesion.estado !== "abierta" || sesion.tableId !== mesa._id) return null;
  return { mesa, sesion, acceso };
}
