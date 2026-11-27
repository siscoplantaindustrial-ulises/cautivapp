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
 * Reservas (docs/features/reservas.md, ADR-012). Dates ("YYYY-MM-DD") and hours ("HH:MM") are in the
 * bar's zone (`configuracion.zonaHoraria`). T8 (L14): ONE nightly window `desde`..`hasta`, the same every
 * day; the diner picks any minute inside it (both ends included) and `inicioMs` is that UTC instant. The
 * cupo is ONE per night, in people: it counts every reservation of the date, whatever minute it chose.
 */
export type Estado = Doc<"reservations">["estado"];
export type ConfigReservas = {
  desde: string;
  hasta: string;
  cupo: number;
  toleranciaMin: number;
  ventanaDias: number;
  limitePorTelefono: number;
};

/** L14: window 20:00–22:00 and cupo 40 (the L2 example) so reservations work without setup; tolerance 15, window 30 days, 2 per phone. */
export const DEFAULT_RESERVAS: ConfigReservas = { desde: "20:00", hasta: "22:00", cupo: 40, toleranciaMin: 15, ventanaDias: 30, limitePorTelefono: 2 };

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
  hora: "Elegí una hora válida (HH:MM).",
  fueraDeHorario: (desde: string, hasta: string) => `Solo se puede reservar entre ${desde} y ${hasta}, ni antes ni después.`,
  yaPaso: "Ese horario ya pasó. Elegí otro.",
  limite: (n: number) => `Ya tenés ${n} reservas activas con este teléfono. Cancelá una o esperá a que pase para reservar otra.`,
  sinCupo: "No hay lugar esa noche para esa cantidad de personas.",
  noCancelable: "Esta reserva ya no se puede cancelar.",
  yaEmpezoCancelar: "La hora de la reserva ya llegó: para cancelarla, comunicate con el bar.",
  transicion: "Esa reserva no puede pasar a ese estado.",
  noPresentadaAntes: "La hora de la reserva todavía no llegó: no se puede marcar como no presentada.",
  configInvalida: "Revisá el horario: desde y hasta se escriben como HH:MM y desde tiene que ser anterior a hasta.",
  cupoInvalido: `El cupo por noche es un número entero de personas, de 1 a ${CUPO_MAX}.`,
  ajustesInvalidos: "Revisá los ajustes: tolerancia 1 a 240 minutos, ventana 1 a 365 días y límite por teléfono 1 a 20.",
} as const;

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;
const TOKEN = /^[0-9a-f]{32}$/;

const entero = (n: number, min: number, max: number) => Number.isSafeInteger(n) && n >= min && n <= max;

const minutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
const ventanaValida = (desde: string, hasta: string) => HORA.test(desde) && HORA.test(hasta) && minutos(desde) < minutos(hasta);

/** Error message of an invalid configuration, or null when it is valid. */
export function validarConfigReservas(c: ConfigReservas): string | null {
  if (!ventanaValida(c.desde, c.hasta)) return MENSAJES_RESERVA.configInvalida;
  if (!entero(c.cupo, 1, CUPO_MAX)) return MENSAJES_RESERVA.cupoInvalido;
  if (!entero(c.toleranciaMin, 1, 240) || !entero(c.ventanaDias, 1, 365) || !entero(c.limitePorTelefono, 1, 20)) {
    return MENSAJES_RESERVA.ajustesInvalidos;
  }
  return null;
}

/**
 * The stored settings, or the defaults when there is no row or field. A document from before T8 holds
 * `franjas` and no window: those are ignored (legacy) and the window and cupo take the defaults.
 */
export async function getReservas(ctx: { db: DatabaseReader }): Promise<ConfigReservas> {
  const r = (await ctx.db.query("configuracion").first())?.reservas;
  if (r === undefined) return { ...DEFAULT_RESERVAS };
  const ventana = r.desde !== undefined && r.hasta !== undefined && ventanaValida(r.desde, r.hasta);
  return {
    desde: ventana ? r.desde! : DEFAULT_RESERVAS.desde,
    hasta: ventana ? r.hasta! : DEFAULT_RESERVAS.hasta,
    cupo: r.cupo !== undefined && entero(r.cupo, 1, CUPO_MAX) ? r.cupo : DEFAULT_RESERVAS.cupo,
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

/** UTC instant of a date and an "HH:MM" hour in the bar's zone. */
export function inicioDeFranja(fecha: string, hora: string, zona: string): number {
  const [y, m, d] = parseFecha(fecha)!;
  return wallToUtc(y, m, d, Number(hora.slice(0, 2)), Number(hora.slice(3, 5)), zona);
}

/** Whether `hora` ("HH:MM") is inside the nightly window, both ends included. */
export const enVentana = (cfg: ConfigReservas, hora: string) =>
  HORA.test(hora) && minutos(hora) >= minutos(cfg.desde) && minutos(hora) <= minutos(cfg.hasta);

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

/** People already holding cupo on a night. Reading the date's whole index range makes concurrent bookings conflict (OCC, R2). */
export async function ocupadas(ctx: { db: DatabaseReader }, fecha: string): Promise<number> {
  const rows = await ctx.db
    .query("reservations")
    .withIndex("by_fecha_hora", (q) => q.eq("fecha", fecha))
    .collect();
  return rows.filter((r) => OCUPAN.includes(r.estado)).reduce((a, r) => a + r.personas, 0);
}

export type Disponible = { fecha: string; libre: number };

/** Whether the night of `fecha` can still take bookings: inside the days window and its last minute has not passed. */
export function nocheAbierta(cfg: ConfigReservas, fecha: string, zona: string, nowMs: number): boolean {
  const dias = diasEntre(hoy(nowMs, zona), fecha);
  return dias >= 0 && dias <= cfg.ventanaDias && inicioDeFranja(fecha, cfg.hasta, zona) > nowMs;
}

/** Free places of a bookable night (0 when full); null when the night is closed. */
export async function nocheConLugar(
  ctx: { db: DatabaseReader },
  cfg: ConfigReservas,
  fecha: string,
  zona: string,
  nowMs: number,
): Promise<number | null> {
  if (!nocheAbierta(cfg, fecha, zona, nowMs)) return null;
  return Math.max(0, cfg.cupo - (await ocupadas(ctx, fecha)));
}

/** L14: the nearest other nights with room for `personas` (closest first, the earlier one on a tie), up to 3. */
export async function alternativas(
  ctx: { db: DatabaseReader },
  cfg: ConfigReservas,
  fecha: string,
  personas: number,
  zona: string,
  nowMs: number,
): Promise<Disponible[]> {
  const out: Disponible[] = [];
  for (let d = 1; d <= cfg.ventanaDias + 1 && out.length < ALTERNATIVAS_MAX; d++) {
    for (const f of [fechaMas(fecha, -d), fechaMas(fecha, d)]) {
      if (out.length >= ALTERNATIVAS_MAX) break;
      const libre = await nocheConLugar(ctx, cfg, f, zona, nowMs);
      if (libre !== null && libre >= personas) out.push({ fecha: f, libre });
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
 * Convex serializes two bookings of the same night (OCC), whatever minute each chose, so the last places are never sold twice.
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
  if (!HORA.test(args.hora)) throw accessError("INVALID_INPUT", MENSAJES_RESERVA.hora);
  if (!enVentana(cfg, args.hora)) throw accessError("INVALID_INPUT", MENSAJES_RESERVA.fueraDeHorario(cfg.desde, cfg.hasta));
  const inicioMs = inicioDeFranja(args.fecha, args.hora, zonaHoraria);
  if (inicioMs <= nowMs) throw accessError("INVALID_INPUT", MENSAJES_RESERVA.yaPaso);

  if (opciones.origen === "publico" && (await activasDelTelefono(ctx, telefono, nowMs)) >= cfg.limitePorTelefono) {
    throw accessError("CONFLICT", MENSAJES_RESERVA.limite(cfg.limitePorTelefono));
  }
  const libre = cfg.cupo - (await ocupadas(ctx, args.fecha));
  if (args.personas > libre) {
    throw new ConvexError({
      code: "CONFLICT",
      message: MENSAJES_RESERVA.sinCupo,
      alternativas: await alternativas(ctx, cfg, args.fecha, args.personas, zonaHoraria, nowMs),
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
  // S7: at the chosen time + tolerance a still-`confirmada` reservation becomes `no_presentada`.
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
