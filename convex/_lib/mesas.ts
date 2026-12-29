import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import { itemsDeSesion } from "./comandas";
import { cuentaDeSesion } from "./cuenta";
import { accessError } from "./errors";
import { personasDeSesion } from "./personas";

/** mesas-y-sesiones: tokens and limits of table sessions (ADR-003, L11: no code). */

export const COMENSALES_MAX = 50;
/** Devices with a live access per session: a full table of the largest size, one phone each. */
export const DISPOSITIVOS_MAX = COMENSALES_MAX;
export const REFERENCIA_MAX = 40;

/** R15: no 0 O 1 I L, which people mix up when reading the key aloud. 31^5 = 28.6 million keys. */
const CLAVE_LETRAS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const CLAVE_LARGO = 5;
/** R15: wrong keys per session and window. Per session, because the device id is chosen by the client. */
export const CLAVE_INTENTOS_MAX = 30;
export const CLAVE_VENTANA_MS = 10 * 60_000;

export function nuevaClaveMesa(): string {
  let clave = "";
  while (clave.length < CLAVE_LARGO) {
    const [b] = crypto.getRandomValues(new Uint8Array(1));
    // Bytes past the last whole multiple are dropped: every character stays equally likely.
    if (b < 256 - (256 % CLAVE_LETRAS.length)) clave += CLAVE_LETRAS[b % CLAVE_LETRAS.length];
  }
  return clave;
}

/** What the diner typed, without the differences that do not matter: case, spaces and dashes. */
export const normalizarClave = (texto: string) => texto.toUpperCase().replace(/[\s-]/g, "");

/** The referencia of a table: trimmed; blank means none (`undefined`); over the limit is rejected. */
export function normalizarReferencia(texto: string | undefined): string | undefined {
  const t = texto?.trim() ?? "";
  if (t === "") return undefined;
  if (t.length > REFERENCIA_MAX) throw accessError("INVALID_INPUT", MESAS_MSG.referenciaLarga);
  return t;
}

export const MESAS_MSG = {
  referenciaLarga: `La referencia no puede superar los ${REFERENCIA_MAX} caracteres.`,
  comensales: `La cantidad de comensales tiene que ser un entero entre 1 y ${COMENSALES_MAX}.`,
  bajarPartes: (partes: number) => `La mesa ya está dividida en ${partes} partes: no se puede bajar de ${partes} comensales.`,
  bajarNombres: (nombres: number) =>
    `La mesa tiene ${nombres === 1 ? "1 nombre cargado" : `${nombres} nombres cargados`}: no se puede bajar de ${nombres} comensales.`,
  inactiva: "La mesa no está activa.",
  yaAbierta: "La mesa ya está abierta.",
  abierta: "La mesa está abierta.",
  cerrada: "La mesa ya está cerrada.",
  saldo: "La mesa tiene saldo pendiente: indicá el motivo para cerrarla.",
  accesoInactivo: "Ese acceso ya no está activo.",
  sinSesion: "La mesa no está abierta.",
  otraSesion: "La mesa se cerró y se volvió a abrir: esta comanda era de la gente anterior.",
  claveApertura: "La clave de apertura no es válida.",
  claveAperturaUsada: "Esa clave de apertura ya se usó en otra mesa.",
  motivoLargo: "El motivo no puede superar los 500 caracteres.",
  /** S7: the motivo of the items voided when a table closes. */
  motivoAutomatico: "mesa cerrada",
  muchos: "Hay demasiados celulares en esta mesa; llamá al mozo.",
  revocado: "El mozo sacó este celular de la mesa. Si es un error, pedile que lo permita de nuevo.",
  pideClave: "Esta mesa ya tiene pedidos. Pedile la clave a alguien de la mesa o al mozo.",
  claveIncorrecta: "Esa clave no es la de esta mesa. Fijate y probá de nuevo.",
  claveBloqueada: "Hubo demasiados intentos con claves equivocadas. Esperá unos minutos o llamá al mozo.",
  noRevocado: "Ese dispositivo no está revocado.",
} as const;

const QR_ID = /^[0-9a-f]{32}$/;
const TOKEN = /^[0-9a-f]{64}$/;
const DISPOSITIVO = /^[A-Za-z0-9_-]{16,64}$/;

export const esQrId = (s: string) => QR_ID.test(s);
export const esToken = (s: string) => TOKEN.test(s);
export const esDispositivo = (s: string) => DISPOSITIVO.test(s);

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function aleatorioHex(bytes: number): string {
  return hex(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function sha256Hex(texto: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return hex(new Uint8Array(digest));
}

/** eliminar-entidades S5: a soft-deleted table reads as missing. */
export async function mesaPorQr(db: DatabaseReader, qrId: string) {
  const mesa = await db
    .query("tables")
    .withIndex("by_qr", (q) => q.eq("qrId", qrId))
    .first();
  return mesa === null || mesa.eliminada === true ? null : mesa;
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

/**
 * R13: closing a table erases what was written about the people who sat there: their names, the
 * referencia and the free text of their calls. Orders, payments and receipts stay for the bar's
 * accounts (refunds, Mercado Pago, the panel), with the people as "Persona N".
 */
export async function borrarDatosDeSesion(ctx: { db: DatabaseWriter }, sessionId: Id<"tableSessions">) {
  await ctx.db.patch(sessionId, { referencia: undefined, clave: undefined, clavesFallidas: undefined });
  for (const [i, p] of (await personasDeSesion(ctx.db, sessionId)).entries()) {
    const nombre = `Persona ${i + 1}`;
    await ctx.db.patch(p._id, { nombre, nombreClave: nombre.toLowerCase() });
  }
  const llamados = await ctx.db
    .query("waiterCalls")
    .withIndex("by_session_estado", (q) => q.eq("sessionId", sessionId))
    .collect();
  // A call with `pagoId` carries a fixed text ("Quiere pagar con ..."), not something a diner wrote.
  for (const l of llamados) if (l.texto !== undefined && l.pagoId === undefined) await ctx.db.patch(l._id, { texto: undefined });
}

/** R15: from the first live item there is a bill to protect, and a new device needs the key. */
export async function pideClave(db: DatabaseReader, sessionId: Id<"tableSessions">): Promise<boolean> {
  return (await itemsDeSesion(db, sessionId)).some((f) => !f.anulado);
}

/** R15: the key to show to who is already in; null while it is not asked for. */
export async function claveVisible(db: DatabaseReader, sesion: Doc<"tableSessions">): Promise<string | null> {
  return sesion.estado === "abierta" && sesion.clave !== undefined && (await pideClave(db, sesion._id)) ? sesion.clave : null;
}

/** R10 (cuenta-en-vivo S11): the table owes money when the session saldo of its bill is > 0. */
export async function tieneSaldoPendiente(db: DatabaseReader, sessionId: Id<"tableSessions">): Promise<boolean> {
  return (await cuentaDeSesion(db, sessionId)).saldo > 0;
}

/** What audit rows keep of a session. */
export function sesionAuditable(s: Doc<"tableSessions">) {
  return {
    tableId: s.tableId,
    estado: s.estado,
    comensales: s.comensales ?? null,
    ...(s.referencia !== undefined ? { referencia: s.referencia } : {}),
    abiertaPor: s.abiertaPor ?? null,
    abiertaEn: s.abiertaEn,
    cerradaPor: s.cerradaPor ?? null,
    cerradaEn: s.cerradaEn ?? null,
    ...(s.reservaId !== undefined ? { reservaId: s.reservaId } : {}),
  };
}

/** What audit rows keep of an access: never the token, its hash or the device id. */
export function accesoAuditable(a: Doc<"tableAccesses">) {
  return {
    sessionId: a.sessionId,
    estado: a.estado,
    creadoEn: a.creadoEn,
    resueltoPor: a.resueltoPor ?? null,
    resueltoEn: a.resueltoEn ?? null,
    finalizadoEn: a.finalizadoEn ?? null,
  };
}

/** The access (any state) of a token on this table; else null. */
export async function accesoDelToken(db: DatabaseReader, qrId: string, token: string) {
  if (!esQrId(qrId) || !esToken(token)) return null;
  const mesa = await mesaPorQr(db, qrId);
  if (mesa === null || !mesa.activa) return null;
  const tokenHash = await sha256Hex(token);
  const acceso = await db
    .query("tableAccesses")
    .withIndex("by_token_hash", (q) => q.eq("tokenHash", tokenHash))
    .first();
  if (acceso === null) return null;
  const sesion = await db.get(acceso.sessionId);
  if (sesion === null || sesion.tableId !== mesa._id) return null;
  return { mesa, sesion, acceso, estado: acceso.estado };
}

/** R8: the open session a diner token gives access to, for this table only; else null. */
export async function sesionDelAcceso(db: DatabaseReader, qrId: string, token: string) {
  const r = await accesoDelToken(db, qrId, token);
  if (r === null || r.estado !== "activo" || r.sesion.estado !== "abierta") return null;
  return { mesa: r.mesa, sesion: r.sesion, acceso: r.acceso };
}

/**
 * blindaje-qa M1 M3: an order of a table whose session is closed is frozen (its bill is closed
 * and the kitchen does not cook for it). Orders without a session (take-away, viandas) pass.
 */
export async function asegurarSesionAbierta(db: DatabaseReader, order: { sessionId?: Id<"tableSessions"> }) {
  if (order.sessionId === undefined) return;
  const sesion = await db.get(order.sessionId);
  if (sesion === null || sesion.estado !== "abierta") throw accessError("CONFLICT", MESAS_MSG.sinSesion);
}
