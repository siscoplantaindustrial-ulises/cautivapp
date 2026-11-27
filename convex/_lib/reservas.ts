import { ConvexError } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { getConfiguracion } from "./configuracion";
import { accessError } from "./errors";
import { avisarReservaNueva, programarRecordatorio } from "./reservasAvisos";
import { normalizarNombre, normalizarTelefono, nuevoToken } from "./takeawayPedido";
import { wallClock, wallToUtc } from "./tiempo";

/**
 * Reservas (docs/features/reservas.md, ADR-012). Dates ("YYYY-MM-DD") and franja hours
 * ("HH:MM") are in the bar's zone (`configuracion.zonaHoraria`); `inicioMs` is the UTC instant
 * of the franja start. A reservation occupies the cupo (people) of its own franja only.
 */
export type Estado = Doc<"reservations">["estado"];
export type FranjaReserva = { dia: number; hora: string; cupo: number };
export type ConfigReservas = {
  franjas: FranjaReserva[];
  toleranciaMin: number;
  ventanaDias: number;
  limitePorTelefono: number;
};

/** L3: no franjas until the bar sets them (no reservations), tolerance 15, window 30, 2 per phone. */
export const DEFAULT_RESERVAS: ConfigReservas = { franjas: [], toleranciaMin: 15, ventanaDias: 30, limitePorTelefono: 2 };

export const PERSONAS_MIN = 1;
export const PERSONAS_MAX = 40;
export const CUPO_MAX = 1000;
export const ALTERNATIVAS_MAX = 3;
const MINUTO_MS = 60_000;

export const MENSAJES_RESERVA = {
  personas: `Las reservas son para ${PERSONAS_MIN} a ${PERSONAS_MAX} personas.`,
  nombre: "Ingresá un nombre de 2 a 60 caracteres.",
  telefono: "Ingresá un teléfono argentino válido, con código de área.",
  fecha: "Elegí una fecha válida.",
  fueraDeVentana: (dias: number) => `Elegí una fecha desde hoy hasta dentro de ${dias} días.`,
  franja: "Elegí una franja horaria disponible.",
  yaEmpezo: "Esa franja ya empezó. Elegí otra.",
  limite: (n: number) => `Ya tenés ${n} reservas activas con este teléfono. Cancelá una o esperá a que pase para reservar otra.`,
  sinCupo: "No hay lugar en esa franja para esa cantidad de personas.",
  noCancelable: "Esta reserva ya no se puede cancelar.",
  yaEmpezoCancelar: "La reserva ya empezó: para cancelarla, comunicate con el bar.",
  transicion: "Esa reserva no puede pasar a ese estado.",
  noPresentadaAntes: "La franja todavía no empezó: no se puede marcar como no presentada.",
  configInvalida: "Revisá las franjas: cada una necesita un día (0 a 6), una hora válida (HH:MM) sin repetir en el día y un cupo entero de 1 o más.",
  ajustesInvalidos: "Revisá los ajustes: tolerancia 1 a 240 minutos, ventana 1 a 365 días y límite por teléfono 1 a 20.",
} as const;

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;
const TOKEN = /^[0-9a-f]{32}$/;

const entero = (n: number, min: number, max: number) => Number.isSafeInteger(n) && n >= min && n <= max;

/** Error message of an invalid configuration, or null when it is valid. */
export function validarConfigReservas(c: ConfigReservas): string | null {
  const vistas = new Set<string>();
  for (const f of c.franjas) {
    const clave = `${f.dia}|${f.hora}`;
    if (!entero(f.dia, 0, 6) || !HORA.test(f.hora) || !entero(f.cupo, 1, CUPO_MAX) || vistas.has(clave)) {
      return MENSAJES_RESERVA.configInvalida;
    }
    vistas.add(clave);
  }
  if (!entero(c.toleranciaMin, 1, 240) || !entero(c.ventanaDias, 1, 365) || !entero(c.limitePorTelefono, 1, 20)) {
    return MENSAJES_RESERVA.ajustesInvalidos;
  }
  return null;
}

/** The stored settings, or the defaults when there is no row or field. */
export async function getReservas(ctx: { db: DatabaseReader }): Promise<ConfigReservas> {
  const r = (await ctx.db.query("configuracion").first())?.reservas;
  if (r === undefined) return { ...DEFAULT_RESERVAS, franjas: [] };
  return {
    franjas: r.franjas.map(({ dia, hora, cupo }) => ({ dia, hora, cupo })),
    toleranciaMin: entero(r.toleranciaMin, 1, 240) ? r.toleranciaMin : DEFAULT_RESERVAS.toleranciaMin,
    ventanaDias: entero(r.ventanaDias, 1, 365) ? r.ventanaDias : DEFAULT_RESERVAS.ventanaDias,
    limitePorTelefono: entero(r.limitePorTelefono, 1, 20) ? r.limitePorTelefono : DEFAULT_RESERVAS.limitePorTelefono,
  };
}

/** Parses "YYYY-MM-DD" (a real calendar date) into [y, m, d], or null. */
export function parseFecha(fecha: string): [number, number, number] | null {
  const m = FECHA.exec(fecha);
  if (m === null) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? [y, mo, d] : null;
}

const dos = (n: number) => String(n).padStart(2, "0");
export const fechaDe = (y: number, m: number, d: number) => `${y}-${dos(m)}-${dos(d)}`;

/** Day of the week of a date, 0 = domingo (same as `takeAway.horario`). */
export const diaDeSemana = ([y, m, d]: [number, number, number]) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();

/** Today's date in the bar zone. */
export function hoy(nowMs: number, zona: string): string {
  const w = wallClock(nowMs, zona);
  return fechaDe(w.y, w.m, w.d);
}

/** The date `dias` after `fecha`. */
export function fechaMas(fecha: string, dias: number): string {
  const [y, m, d] = parseFecha(fecha)!;
  const dt = new Date(Date.UTC(y, m - 1, d + dias));
  return fechaDe(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/** Days from `desde` to `hasta` (both valid dates); negative when `hasta` is earlier. */
export function diasEntre(desde: string, hasta: string): number {
  const a = parseFecha(desde)!;
  const b = parseFecha(hasta)!;
  return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86_400_000);
}

/** UTC instant of the franja start. */
export function inicioDeFranja(fecha: string, hora: string, zona: string): number {
  const [y, m, d] = parseFecha(fecha)!;
  return wallToUtc(y, m, d, Number(hora.slice(0, 2)), Number(hora.slice(3, 5)), zona);
}

/** Franjas of a date (valid), sorted by hour. */
export function franjasDeFecha(cfg: ConfigReservas, fecha: string): Array<{ hora: string; cupo: number }> {
  const dia = diaDeSemana(parseFecha(fecha)!);
  return cfg.franjas
    .filter((f) => f.dia === dia)
    .map(({ hora, cupo }) => ({ hora, cupo }))
    .sort((a, b) => (a.hora < b.hora ? -1 : a.hora > b.hora ? 1 : 0));
}

/** Estados that hold cupo: a party that is expected or arrived. `no_presentada` and `cancelada` free it (R1, R4). */
export const OCUPAN: readonly Estado[] = ["pendiente", "confirmada", "finalizada"];
/** Estados of an active reservation (still to come): they count for the phone limit. */
export const ACTIVAS: readonly Estado[] = ["pendiente", "confirmada"];

/** What audit rows keep of a reservation. */
export const resumenReserva = (r: Doc<"reservations">) => ({ estado: r.estado, personas: r.personas, fecha: r.fecha, hora: r.hora });

/** S8: legal moves. */
export const TRANSICIONES: Record<Estado, readonly Estado[]> = {
  pendiente: ["confirmada", "rechazada", "cancelada"],
  confirmada: ["cancelada", "finalizada", "no_presentada"],
  rechazada: [],
  cancelada: [],
  finalizada: [],
  no_presentada: [],
};

export function puedeTransitar(de: Estado, a: Estado): boolean {
  return TRANSICIONES[de].includes(a);
}

/** S8: throws INVALID_TRANSITION unless the move is legal. */
export function assertTransicion(de: Estado, a: Estado, mensaje: string = MENSAJES_RESERVA.transicion): void {
  if (!puedeTransitar(de, a)) throw accessError("INVALID_TRANSITION", mensaje);
}

/** People already holding cupo in a franja. Reading the index range makes concurrent bookings conflict (OCC, R2). */
export async function ocupadas(ctx: { db: DatabaseReader }, fecha: string, hora: string): Promise<number> {
  const rows = await ctx.db
    .query("reservations")
    .withIndex("by_fecha_hora", (q) => q.eq("fecha", fecha).eq("hora", hora))
    .collect();
  return rows.filter((r) => OCUPAN.includes(r.estado)).reduce((a, r) => a + r.personas, 0);
}

export type Disponible = { fecha: string; hora: string; libre: number };

/** Franjas of a date that have not started, with their free places (`libre` 0 when full). */
export async function franjasConLugar(
  ctx: { db: DatabaseReader },
  cfg: ConfigReservas,
  fecha: string,
  zona: string,
  nowMs: number,
): Promise<Disponible[]> {
  const out: Disponible[] = [];
  for (const f of franjasDeFecha(cfg, fecha)) {
    if (inicioDeFranja(fecha, f.hora, zona) <= nowMs) continue;
    out.push({ fecha, hora: f.hora, libre: Math.max(0, f.cupo - (await ocupadas(ctx, fecha, f.hora))) });
  }
  return out;
}

const minutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));

/** L3: nearest franjas with room for `personas`: same day first (closest hour first), then the following days, up to 3. */
export async function alternativas(
  ctx: { db: DatabaseReader },
  cfg: ConfigReservas,
  fecha: string,
  hora: string,
  personas: number,
  zona: string,
  nowMs: number,
): Promise<Disponible[]> {
  const out: Disponible[] = [];
  const mismoDia = (await franjasConLugar(ctx, cfg, fecha, zona, nowMs))
    .filter((d) => d.hora !== hora && d.libre >= personas)
    .sort((a, b) => Math.abs(minutos(a.hora) - minutos(hora)) - Math.abs(minutos(b.hora) - minutos(hora)) || (a.hora < b.hora ? -1 : 1));
  out.push(...mismoDia.slice(0, ALTERNATIVAS_MAX));
  const ultima = fechaMas(hoy(nowMs, zona), cfg.ventanaDias);
  for (let f = fechaMas(fecha, 1); out.length < ALTERNATIVAS_MAX && diasEntre(f, ultima) >= 0; f = fechaMas(f, 1)) {
    for (const d of await franjasConLugar(ctx, cfg, f, zona, nowMs)) {
      if (d.libre >= personas && out.length < ALTERNATIVAS_MAX) out.push(d);
    }
  }
  return out;
}

export type DatosReserva = {
  fecha: string;
  hora: string;
  personas: number;
  nombre: string;
  telefono: string;
  observaciones?: string;
};

const OBSERVACIONES_MAX = 300;

/** Active reservations (still to come) of a phone. */
async function activasDelTelefono(ctx: { db: DatabaseReader }, telefono: string, nowMs: number): Promise<number> {
  const rows = await ctx.db
    .query("reservations")
    .withIndex("by_telefono", (q) => q.eq("telefono", telefono))
    .collect();
  return rows.filter((r) => ACTIVAS.includes(r.estado) && r.inicioMs > nowMs).length;
}

/**
 * S1 S3 S5 R2: validates and stores a reservation as `confirmada` (L3: always automatic), or
 * throws and stores nothing. Used by the public booking and the staff phone booking; the latter
 * skips the phone limit and never the cupo. The cupo is read and written in this one mutation:
 * Convex serializes two bookings of the same franja (OCC), so the last places are never sold twice.
 */
export async function crearReserva(
  ctx: MutationCtx,
  args: DatosReserva,
  opciones: { origen: "publico" | "staff"; creadaPor?: Id<"users"> },
): Promise<{ id: Id<"reservations">; token: string }> {
  const nowMs = Date.now();
  if (!entero(args.personas, PERSONAS_MIN, PERSONAS_MAX)) throw accessError("INVALID_INPUT", MENSAJES_RESERVA.personas);
  const nombre = normalizarNombre(args.nombre);
  if (nombre === null) throw accessError("INVALID_INPUT", MENSAJES_RESERVA.nombre);
  const telefono = normalizarTelefono(args.telefono);
  if (telefono === null) throw accessError("INVALID_INPUT", MENSAJES_RESERVA.telefono);
  const observaciones = args.observaciones?.trim();
  if (observaciones !== undefined && [...observaciones].length > OBSERVACIONES_MAX) {
    throw accessError("INVALID_INPUT", `Las observaciones admiten hasta ${OBSERVACIONES_MAX} caracteres.`);
  }
  if (parseFecha(args.fecha) === null) throw accessError("INVALID_INPUT", MENSAJES_RESERVA.fecha);

  const { zonaHoraria } = await getConfiguracion(ctx);
  const cfg = await getReservas(ctx);
  const dias = diasEntre(hoy(nowMs, zonaHoraria), args.fecha);
  if (dias < 0 || dias > cfg.ventanaDias) throw accessError("INVALID_INPUT", MENSAJES_RESERVA.fueraDeVentana(cfg.ventanaDias));
  const franja = franjasDeFecha(cfg, args.fecha).find((f) => f.hora === args.hora);
  if (franja === undefined) throw accessError("INVALID_INPUT", MENSAJES_RESERVA.franja);
  const inicioMs = inicioDeFranja(args.fecha, args.hora, zonaHoraria);
  if (inicioMs <= nowMs) throw accessError("INVALID_INPUT", MENSAJES_RESERVA.yaEmpezo);

  if (opciones.origen === "publico" && (await activasDelTelefono(ctx, telefono, nowMs)) >= cfg.limitePorTelefono) {
    throw accessError("CONFLICT", MENSAJES_RESERVA.limite(cfg.limitePorTelefono));
  }
  const libre = franja.cupo - (await ocupadas(ctx, args.fecha, args.hora));
  if (args.personas > libre) {
    throw new ConvexError({
      code: "CONFLICT",
      message: MENSAJES_RESERVA.sinCupo,
      alternativas: await alternativas(ctx, cfg, args.fecha, args.hora, args.personas, zonaHoraria, nowMs),
    });
  }

  const token = nuevoToken();
  const id = await ctx.db.insert("reservations", {
    fecha: args.fecha,
    hora: args.hora,
    inicioMs,
    personas: args.personas,
    nombre,
    telefono,
    observaciones: observaciones === undefined || observaciones === "" ? undefined : observaciones,
    estado: "confirmada",
    token,
    origen: opciones.origen,
    creadaPor: opciones.creadaPor,
  });
  // S7: at start + tolerance a still-`confirmada` reservation becomes `no_presentada`.
  await ctx.scheduler.runAt(inicioMs + cfg.toleranciaMin * MINUTO_MS, internal.reservas.vencer, { recordId: id });
  // S9: staff push now; the diner reminder (sent only if they opt in) at 12:00 bar time of the day.
  await avisarReservaNueva(ctx, { _id: id, fecha: args.fecha, hora: args.hora, personas: args.personas, nombre });
  await programarRecordatorio(ctx, { _id: id, fecha: args.fecha, inicioMs }, zonaHoraria, nowMs);
  return { id, token };
}

/** The reservation of a link token, or null (malformed or unknown token). */
export async function reservaPorToken(ctx: { db: DatabaseReader }, token: string) {
  if (!TOKEN.test(token)) return null;
  return ctx.db
    .query("reservations")
    .withIndex("by_token", (q) => q.eq("token", token))
    .unique();
}
