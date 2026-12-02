import type { DatabaseReader } from "../_generated/server";
import { PRECIO_MAX } from "./carta";
import { wallClock, wallToUtc } from "./tiempo";

/**
 * Viandas rules (docs/features/viandas.md, odd/tasks/viandas.md S2, S6, S11). A day of
 * the menu is a calendar day of the bar ("YYYY-MM-DD" in the bar's zone; viandas are a
 * lunch service, so the day is the calendar day, not the bar day of `cierreDia`). There is
 * a single pickup franja and a single hora de cierre for every day, configured once in
 * `configuracion.viandas` (L20, L21), "HH:MM" on the order's day. Pure functions except
 * `getViandas`.
 */
export type FranjaVianda = { desde: string; hasta: string };
export type ConfigViandas = { cierre: string; retiro: FranjaVianda };
export type PlatoInput = { nombre: string; descripcion?: string; precio: number; cupo: number; guarniciones: string[] };
export type Plato = { nombre: string; descripcion?: string; precio: number; cupo: number; guarniciones: string[] };

/** L21: used until the bar configures its own: pickup 12:00–14:00, cierre 11:00. */
export const CONFIG_VIANDAS_DEFAULT: ConfigViandas = { cierre: "11:00", retiro: { desde: "12:00", hasta: "14:00" } };
/** L2: only today and tomorrow can be ordered. */
export const DIAS_PEDIBLES = 2;

export const MENSAJES_VIANDAS = {
  fechaInvalida: "Elegí un día válido.",
  diaPasado: "Ese día ya pasó.",
  horaInvalida: "Revisá las horas: usá el formato HH:MM.",
  franjaInvalida: "La franja de retiro tiene que terminar después de empezar.",
  cierreTarde: "El cierre tiene que ser anterior al inicio de la franja de retiro.",
  nombreInvalido: "El nombre del plato tiene que tener entre 2 y 60 caracteres.",
  descripcionLarga: "La descripción puede tener hasta 300 caracteres.",
  precioInvalido: "El precio tiene que ser un monto mayor a cero.",
  precioAlto: "El precio es demasiado alto.",
  cupoInvalido: "El cupo tiene que ser un número entero mayor o igual a 1.",
  cupoAlto: "El cupo no puede superar las 500 viandas por plato.",
  platoRepetido: "Ya cargaste un plato con ese nombre ese día.",
  guarnicionInvalida: "Cada guarnición tiene que tener entre 2 y 40 caracteres.",
  cupoMenorAPedidos: (n: number) => `El cupo no puede ser menor a las viandas ya pedidas (${n}).`,
  platoConPedidos: "Ese plato ya tiene pedidos: no se puede quitar.",
  destinoConMenu: "Ese día ya tiene platos cargados.",
  origenVacio: "El día que querés copiar no tiene platos.",
  cantidadInvalida: "La cantidad tiene que ser entre 1 y 10.",
  guarnicionAjena: "Elegí una guarnición de ese plato.",
  fueraDeVentana: "Solo se pueden pedir viandas para hoy y mañana.",
  cerrado: "Ya cerraron los pedidos de viandas para ese día.",
  sinCupo: (plato: string) => `No queda cupo de ${plato}.`,
  pocoCupo: (n: number) => (n === 1 ? "Solo queda 1 vianda de ese plato." : `Solo quedan ${n} viandas de ese plato.`),
  proximoDia: (etiqueta: string | null) =>
    etiqueta === null ? "Por ahora no hay otro día disponible." : `Próximo día disponible: ${etiqueta}.`,
  sinTelefono: "Necesitamos un teléfono de contacto: cargalo en tu cuenta o en el pedido.",
  telefonoInvalido: "Ingresá un teléfono argentino válido.",
  cancelarCerrado: "Ya cerraron los pedidos de ese día: no se puede cancelar.",
  gestionarDesdeViandas: "Los pedidos de viandas se gestionan desde Viandas.",
  motivoCliente: "Cancelado por el cliente",
} as const;

/** Sanity cap of the daily cupo of a plato. */
export const CUPO_MAX = 500;

/** S11: viandas per order. */
export const CANTIDAD_MAX = 10;

const DIAS_SEMANA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** "jueves 19/11": how a day is named to the customer (S13). */
export function etiquetaDia(fecha: string): string {
  const [y, m, d] = fecha.split("-").map(Number);
  return `${DIAS_SEMANA[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${dosDigitos(d)}/${dosDigitos(m)}`;
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

function dosDigitos(n: number) {
  return String(n).padStart(2, "0");
}
const aFecha = (y: number, m: number, d: number) => `${y}-${dosDigitos(m)}-${dosDigitos(d)}`;

/** A real calendar day written "YYYY-MM-DD". */
export function fechaValida(fecha: string): boolean {
  const m = FECHA.exec(fecha);
  if (m === null) return false;
  const [y, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mes - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mes - 1 && dt.getUTCDate() === d;
}

/** Calendar day of the bar at an instant. */
export function fechaDelBar(ms: number, zona: string): string {
  const w = wallClock(ms, zona);
  return aFecha(w.y, w.m, w.d);
}

/** `fecha` moved `dias` calendar days (negative goes back). */
export function fechaMasDias(fecha: string, dias: number): string {
  const [y, m, d] = fecha.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + dias));
  return aFecha(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/** L2: the days a customer can order at this instant (today and tomorrow). */
export function diasPedibles(ms: number, zona: string): string[] {
  const hoy = fechaDelBar(ms, zona);
  return Array.from({ length: DIAS_PEDIBLES }, (_, i) => fechaMasDias(hoy, i));
}

/** UTC instant at which the bar's clock reads `hora` on `fecha`. */
export function instanteEn(fecha: string, hora: string, zona: string): number {
  const [y, m, d] = fecha.split("-").map(Number);
  return wallToUtc(y, m, d, Number(hora.slice(0, 2)), Number(hora.slice(3, 5)), zona);
}

/** S11: error message for an invalid configuration (franja ends the same day), or null. */
export function validarConfigViandas(config: ConfigViandas): string | null {
  const { cierre, retiro } = config;
  if (!HORA.test(cierre) || !HORA.test(retiro.desde) || !HORA.test(retiro.hasta)) return MENSAJES_VIANDAS.horaInvalida;
  if (retiro.hasta <= retiro.desde) return MENSAJES_VIANDAS.franjaInvalida;
  if (cierre >= retiro.desde) return MENSAJES_VIANDAS.cierreTarde;
  return null;
}

/** The configured franja and cierre, or the defaults while the bar has not set them (L21). */
export async function getViandas(ctx: { db: DatabaseReader }): Promise<ConfigViandas> {
  const v = (await ctx.db.query("configuracion").first())?.viandas;
  if (v === undefined) return { cierre: CONFIG_VIANDAS_DEFAULT.cierre, retiro: { ...CONFIG_VIANDAS_DEFAULT.retiro } };
  return { cierre: v.cierre, retiro: { desde: v.retiro.desde, hasta: v.retiro.hasta } };
}

const limpiar = (s: string) => s.trim().replace(/\s+/g, " ");

/** Case- and whitespace-insensitive key of a plato name, to spot a repeated plato in a day. */
export const claveNombrePlato = (nombre: string) => limpiar(nombre).toLocaleLowerCase("es");

/** S2 S11: the plato trimmed (repeated guarniciones dropped, case-insensitive), or the error. */
export function prepararPlato(input: PlatoInput): { plato: Plato } | { error: string } {
  const nombre = limpiar(input.nombre);
  if (nombre.length < 2 || nombre.length > 60) return { error: MENSAJES_VIANDAS.nombreInvalido };
  const descripcion = input.descripcion === undefined ? "" : limpiar(input.descripcion);
  if (descripcion.length > 300) return { error: MENSAJES_VIANDAS.descripcionLarga };
  if (!Number.isSafeInteger(input.precio) || input.precio <= 0) return { error: MENSAJES_VIANDAS.precioInvalido };
  if (input.precio > PRECIO_MAX) return { error: MENSAJES_VIANDAS.precioAlto };
  if (!Number.isSafeInteger(input.cupo) || input.cupo < 1) return { error: MENSAJES_VIANDAS.cupoInvalido };
  if (input.cupo > CUPO_MAX) return { error: MENSAJES_VIANDAS.cupoAlto };
  const guarniciones: string[] = [];
  const vistas = new Set<string>();
  for (const g of input.guarniciones.map(limpiar)) {
    if (g.length < 2 || g.length > 40) return { error: MENSAJES_VIANDAS.guarnicionInvalida };
    const clave = g.toLocaleLowerCase("es");
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    guarniciones.push(g);
  }
  const plato: Plato = { nombre, precio: input.precio, cupo: input.cupo, guarniciones };
  if (descripcion !== "") plato.descripcion = descripcion;
  return { plato };
}
