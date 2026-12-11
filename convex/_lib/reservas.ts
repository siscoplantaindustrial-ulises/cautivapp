import { ConvexError } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { getConfiguracion } from "./configuracion";
import { accessError } from "./errors";
import { avisarReservaNueva, programarRecordatorio, rotuloCorto } from "./reservasAvisos";
import { normalizarNombre, normalizarTelefono, nuevoToken } from "./takeawayPedido";
import { largoVisible } from "./texto";
import { wallClock, wallToUtc } from "./tiempo";

/**
 * Reservas (docs/features/reservas.md, ADR-012). Dates ("YYYY-MM-DD") and hours ("HH:MM") are in the
 * bar's zone (`configuracion.zonaHoraria`). T8 (L14): ONE nightly window `desde`..`hasta`, the same every
 * day; the diner picks any minute inside it (both ends included) and `inicioMs` is that UTC instant. The
 * cupo is ONE per night, in TABLES (T9, S13): it counts the tables of every reservation of the date,
 * whatever minute it chose. A reservation holds ceil(personas / personasPorMesa) tables, fixed when booked.
 */
export type Estado = Doc<"reservations">["estado"];
export type ConfigReservas = {
  desde: string;
  hasta: string;
  /** Tables available for reservations each night. */
  mesas: number;
  /** People each table seats (the same for all). */
  personasPorMesa: number;
  toleranciaMin: number;
  ventanaDias: number;
  limitePorTelefono: number;
};

/** L14 L16: window 20:00–22:00, 15 mesas of 2 people (the owner example) so reservations work without setup; tolerance 15, window 30 days, 2 per phone. */
export const DEFAULT_RESERVAS: ConfigReservas = { desde: "20:00", hasta: "22:00", mesas: 15, personasPorMesa: 2, toleranciaMin: 15, ventanaDias: 30, limitePorTelefono: 2 };

export const PERSONAS_MIN = 1;
export const PERSONAS_MAX = 40;
export const MESAS_MAX = 200;
export const PERSONAS_POR_MESA_MAX = 20;
export const ALTERNATIVAS_MAX = 3;
const MINUTO_MS = 60_000;

export const MENSAJES_RESERVA = {
  personas: `Las reservas son para ${PERSONAS_MIN} a ${PERSONAS_MAX} personas.`,
  nombre: "Ingresá un nombre de 2 a 60 caracteres.",
  telefono: "Ingresá un teléfono argentino válido, con código de área.",
  fecha: "Elegí una fecha válida.",
  mes: "Elegí un mes válido.",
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
  mesasInvalidas: `Las mesas para reservas son un número entero, de 1 a ${MESAS_MAX}.`,
  personasPorMesaInvalidas: `Personas por mesa es un número entero, de 1 a ${PERSONAS_POR_MESA_MAX}.`,
  duplicada: "Ya tenés una reserva igual (misma fecha, hora y cantidad de personas) con este teléfono. Revisá el enlace que te llegó.",
  mesasBajoReservado: (mesas: number, rotulo: string, ocupadas: number) =>
    `No se puede bajar a ${mesas} ${mesas === 1 ? "mesa" : "mesas"}: la noche del ${rotulo} ya tiene ${ocupadas} ${ocupadas === 1 ? "mesa reservada" : "mesas reservadas"}. Cancelá reservas o elegí un número mayor.`,
  ventanaConReservas: (n: number, desde: string, hasta: string) =>
    `No se puede achicar el horario a ${desde}–${hasta}: ${n} ${n === 1 ? "reserva vigente queda" : "reservas vigentes quedan"} fuera de ese horario. Cancelalas primero o ampliá el horario.`,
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
  if (!entero(c.mesas, 1, MESAS_MAX)) return MENSAJES_RESERVA.mesasInvalidas;
  if (!entero(c.personasPorMesa, 1, PERSONAS_POR_MESA_MAX)) return MENSAJES_RESERVA.personasPorMesaInvalidas;
  if (!entero(c.toleranciaMin, 1, 240) || !entero(c.ventanaDias, 1, 365) || !entero(c.limitePorTelefono, 1, 20)) {
    return MENSAJES_RESERVA.ajustesInvalidos;
  }
  return null;
}

/**
 * The stored settings, or the defaults when there is no row or field. A document from before T8 holds
 * `franjas` and no window, one from T8 holds `cupo` in people: both are ignored (legacy) and the window,
 * mesas and personasPorMesa take the defaults.
 */
export async function getReservas(ctx: { db: DatabaseReader }): Promise<ConfigReservas> {
  const r = (await ctx.db.query("configuracion").first())?.reservas;
  if (r === undefined) return { ...DEFAULT_RESERVAS };
  const ventana = r.desde !== undefined && r.hasta !== undefined && ventanaValida(r.desde, r.hasta);
  return {
    desde: ventana ? r.desde! : DEFAULT_RESERVAS.desde,
    hasta: ventana ? r.hasta! : DEFAULT_RESERVAS.hasta,
    mesas: r.mesas !== undefined && entero(r.mesas, 1, MESAS_MAX) ? r.mesas : DEFAULT_RESERVAS.mesas,
    personasPorMesa:
      r.personasPorMesa !== undefined && entero(r.personasPorMesa, 1, PERSONAS_POR_MESA_MAX) ? r.personasPorMesa : DEFAULT_RESERVAS.personasPorMesa,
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

/** Estados that count as a reserved table in the month view (reservas-historial L3a): booked and kept, arrived or no-show. */
export const RESERVADAS: readonly Estado[] = ["confirmada", "finalizada", "no_presentada"];

/** "YYYY-MM" → its first date and the first date of the next month (a half-open range over `fecha`), or null. */
export function rangoDeMes(mes: string): { desde: string; hasta: string } | null {
  if (!/^\d{4}-\d{2}$/.test(mes)) return null;
  const desde = `${mes}-01`;
  const p = parseFecha(desde);
  if (p === null) return null;
  const sig = new Date(Date.UTC(p[0], p[1], 1));
  return { desde, hasta: fechaDe(sig.getUTCFullYear(), sig.getUTCMonth() + 1, 1) };
}

/** What audit rows keep of a reservation. */
export const resumenReserva = (r: Doc<"reservations">) => ({ estado: r.estado, personas: r.personas, fecha: r.fecha, hora: r.hora });

/** S13: tables a party of `personas` needs. */
export const mesasDe = (personas: number, personasPorMesa: number) => Math.ceil(personas / personasPorMesa);

/** Tables a stored reservation holds: the ones fixed when booking; a pre-T9 reservation, by the current personasPorMesa. */
export const mesasDeReserva = (r: Doc<"reservations">, cfg: ConfigReservas) => r.mesas ?? mesasDe(r.personas, cfg.personasPorMesa);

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

/** Tables already held on a night. Reading the date's whole index range makes concurrent bookings conflict (OCC, R2). */
export async function mesasOcupadas(ctx: { db: DatabaseReader }, cfg: ConfigReservas, fecha: string): Promise<number> {
  const rows = await ctx.db
    .query("reservations")
    .withIndex("by_fecha_hora", (q) => q.eq("fecha", fecha))
    .collect();
  return rows.filter((r) => OCUPAN.includes(r.estado)).reduce((a, r) => a + mesasDeReserva(r, cfg), 0);
}

/** Whether the night of `fecha` can still take bookings: inside the days window and its last minute has not passed. */
export function nocheAbierta(cfg: ConfigReservas, fecha: string, zona: string, nowMs: number): boolean {
  const dias = diasEntre(hoy(nowMs, zona), fecha);
  return dias >= 0 && dias <= cfg.ventanaDias && inicioDeFranja(fecha, cfg.hasta, zona) > nowMs;
}

/** Whether a party of `personas` fits a night (its tables ≤ the free ones); false when the night is closed. */
export async function nocheEntra(
  ctx: { db: DatabaseReader },
  cfg: ConfigReservas,
  fecha: string,
  personas: number,
  zona: string,
  nowMs: number,
): Promise<boolean> {
  if (!nocheAbierta(cfg, fecha, zona, nowMs)) return false;
  return mesasDe(personas, cfg.personasPorMesa) <= cfg.mesas - (await mesasOcupadas(ctx, cfg, fecha));
}

export type Disponible = { fecha: string };

/** L14 L16: the nearest other nights where the party of `personas` fits (closest first, the earlier one on a tie), up to 3; no counts. */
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
      if (await nocheEntra(ctx, cfg, f, personas, zona, nowMs)) out.push({ fecha: f });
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

/** C1: an active reservation of the same phone, date, hour and party already exists (a double tap on "Reservar"). */
async function esDuplicada(ctx: { db: DatabaseReader }, telefono: string, args: DatosReserva, nowMs: number): Promise<boolean> {
  const rows = await ctx.db
    .query("reservations")
    .withIndex("by_telefono", (q) => q.eq("telefono", telefono))
    .collect();
  return rows.some((r) => ACTIVAS.includes(r.estado) && r.inicioMs > nowMs && r.fecha === args.fecha && r.hora === args.hora && r.personas === args.personas);
}

/**
 * S10 (P6 P7): why saving `nueva` would break what is already booked, or null. From today on, no night may hold more
 * tables than the new total, and no active reservation still to come may fall outside the new window.
 */
export async function conflictoDeConfig(ctx: { db: DatabaseReader }, nueva: ConfigReservas, zona: string, nowMs: number): Promise<string | null> {
  const rows = await ctx.db
    .query("reservations")
    .withIndex("by_fecha_hora", (q) => q.gte("fecha", hoy(nowMs, zona)))
    .collect();
  const fuera = rows.filter((r) => ACTIVAS.includes(r.estado) && r.inicioMs > nowMs && !enVentana(nueva, r.hora)).length;
  if (fuera > 0) return MENSAJES_RESERVA.ventanaConReservas(fuera, nueva.desde, nueva.hasta);
  const porNoche = new Map<string, number>();
  for (const r of rows) if (OCUPAN.includes(r.estado)) porNoche.set(r.fecha, (porNoche.get(r.fecha) ?? 0) + mesasDeReserva(r, nueva));
  for (const [fecha, ocupadas] of [...porNoche].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (ocupadas > nueva.mesas) return MENSAJES_RESERVA.mesasBajoReservado(nueva.mesas, rotuloCorto(fecha), ocupadas);
  }
  return null;
}

/**
 * S1 S3 S5 R2: validates and stores a reservation as `confirmada` (L3: always automatic), or
 * throws and stores nothing. Used by the public booking and the staff phone booking; the latter
 * skips the phone limit and never the cupo. The cupo is read and written in this one mutation:
 * Convex serializes two bookings of the same night (OCC), whatever minute each chose, so the last tables are never sold twice.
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
  if (observaciones !== undefined && largoVisible(observaciones) > OBSERVACIONES_MAX) {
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
  if (opciones.origen === "publico" && (await esDuplicada(ctx, telefono, args, nowMs))) {
    throw accessError("CONFLICT", MENSAJES_RESERVA.duplicada);
  }
  const mesas = mesasDe(args.personas, cfg.personasPorMesa);
  if (mesas > cfg.mesas - (await mesasOcupadas(ctx, cfg, args.fecha))) {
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
    mesas,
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
