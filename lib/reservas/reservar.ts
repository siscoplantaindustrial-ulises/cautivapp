/** Reglas puras de la reserva pública (docs/features/reservas.md S1 S3 S4 S5, ADR-012). El servidor vuelve a validar todo. */

import { ConvexError } from "convex/values";
import { fechaDelBar, fechaMasDias } from "@/convex/_lib/viandas";

/** Ventana por defecto (L2): la configurada en el bar manda en el servidor, que rechaza lo que se pase. */
export const VENTANA_POR_DEFECTO = 30;
export const PERSONAS_MIN = 1;
export const PERSONAS_MAX = 40;
export const NOMBRE_MIN = 2;
export const NOMBRE_MAX = 60;
export const OBSERVACIONES_MAX = 300;

export type FormReservaPublica = { fecha: string; hora: string; personas: string; nombre: string; telefono: string; observaciones: string };
export type ValorReservaPublica = { fecha: string; hora: string; personas: number; nombre: string; telefono: string; observaciones?: string };
export type ResultadoReserva = { ok: true; valor: ValorReservaPublica } | { ok: false; mensaje: string };
export type RangoFechas = { min: string; max: string };
/** La ventana nocturna (`reservas:disponibilidad`): `desde` y `hasta` "HH:MM". */
export type VentanaHoraria = { desde: string; hasta: string };

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Cualquier minuto de `desde` a `hasta`, los dos incluidos (L14). */
export function enVentanaHoraria(hora: string, v: VentanaHoraria): boolean {
  return HORA.test(hora) && hora >= v.desde && hora <= v.hasta;
}

/** El mismo mensaje que el servidor cuando la hora cae fuera de la ventana. */
export const mensajeFueraDeHorario = (v: VentanaHoraria) => `Solo se puede reservar entre ${v.desde} y ${v.hasta}, ni antes ni después.`;

/** Lo evidente de la hora; sin ventana cargada, solo el formato (el servidor decide). */
export function validarHora(hora: string, ventana: VentanaHoraria | null): string | null {
  const h = hora.trim();
  if (h === "") return "Elegí la hora de la reserva.";
  if (!HORA.test(h)) return "Elegí una hora válida (HH:MM).";
  if (ventana !== null && !enVentanaHoraria(h, ventana)) return mensajeFueraDeHorario(ventana);
  return null;
}

/** Fechas reservables: desde hoy (día del bar) hasta hoy + ventana. */
export function rangoDeFechas(ahoraMs: number, zona: string, ventanaDias: number = VENTANA_POR_DEFECTO): RangoFechas {
  const min = fechaDelBar(ahoraMs, zona);
  return { min, max: fechaMasDias(min, ventanaDias) };
}

/** Lo evidente antes de llamar, con los mismos mensajes que el servidor. */
export function convertirReservaPublica(f: FormReservaPublica, rango: RangoFechas, ventana: VentanaHoraria | null): ResultadoReserva {
  const fecha = f.fecha.trim();
  if (fecha === "") return { ok: false, mensaje: "Elegí una fecha." };
  if (fecha < rango.min || fecha > rango.max) return { ok: false, mensaje: `Elegí una fecha desde hoy hasta el ${rango.max}.` };
  const errorHora = validarHora(f.hora, ventana);
  if (errorHora !== null) return { ok: false, mensaje: errorHora };
  const texto = f.personas.trim();
  const personas = /^\d+$/.test(texto) ? Number(texto) : NaN;
  if (!Number.isInteger(personas) || personas < PERSONAS_MIN || personas > PERSONAS_MAX) {
    return { ok: false, mensaje: `Las reservas son para ${PERSONAS_MIN} a ${PERSONAS_MAX} personas.` };
  }
  const nombre = f.nombre.trim().replace(/\s+/g, " ");
  if ([...nombre].length < NOMBRE_MIN || [...nombre].length > NOMBRE_MAX) {
    return { ok: false, mensaje: `Ingresá un nombre de ${NOMBRE_MIN} a ${NOMBRE_MAX} caracteres.` };
  }
  const telefono = f.telefono.trim();
  if (telefono === "") return { ok: false, mensaje: "Ingresá tu teléfono." };
  const digitos = telefono.replace(/\D/g, "").length;
  if (!/^[\d\s()+.-]+$/.test(telefono) || digitos < 8 || digitos > 15) {
    return { ok: false, mensaje: "Ingresá un teléfono válido, con código de área." };
  }
  const observaciones = f.observaciones.trim();
  if ([...observaciones].length > OBSERVACIONES_MAX) {
    return { ok: false, mensaje: `Las observaciones admiten hasta ${OBSERVACIONES_MAX} caracteres.` };
  }
  return {
    ok: true,
    valor: { fecha, hora: f.hora.trim(), personas, nombre, telefono, ...(observaciones === "" ? {} : { observaciones }) },
  };
}

/** La cantidad de personas escrita, si es un entero válido (para preguntar si el grupo entra); null si no. */
export function personasDeTexto(texto: string): number | null {
  const t = texto.trim();
  const n = /^\d+$/.test(t) ? Number(t) : NaN;
  return Number.isInteger(n) && n >= PERSONAS_MIN && n <= PERSONAS_MAX ? n : null;
}

/** "Sin cupo": el conflicto que el servidor acompaña con las noches cercanas (aunque no haya ninguna). */
export function esSinCupo(error: unknown): boolean {
  if (!(error instanceof ConvexError)) return false;
  const data: unknown = error.data;
  if (typeof data !== "object" || data === null) return false;
  const { code, alternativas } = data as { code?: unknown; alternativas?: unknown };
  return code === "CONFLICT" && Array.isArray(alternativas);
}

/** El mensaje en español del servidor tal cual; el genérico para cualquier otra cosa (nunca internos). */
export function mensajeDeReserva(error: unknown, generico: string): string {
  if (error instanceof ConvexError) {
    const data: unknown = error.data;
    if (typeof data === "object" && data !== null) {
      const { message } = data as { message?: unknown };
      if (typeof message === "string" && message !== "") return message;
    }
  }
  return generico;
}

const ESTADOS: Record<string, string> = {
  pendiente: "Pendiente",
  confirmada: "Confirmada",
  rechazada: "Rechazada",
  cancelada: "Cancelada",
  finalizada: "Llegó",
  no_presentada: "No se presentó",
};

export function etiquetaEstado(estado: string): string {
  return Object.hasOwn(ESTADOS, estado) ? ESTADOS[estado] : estado;
}

export const rutaReserva = (token: string) => `/reserva/${encodeURIComponent(token)}`;
export const urlReserva = (origen: string, token: string) => `${origen}${rutaReserva(token)}`;

/** S14: el enlace como se muestra al comensal (sin "https://"); sin origen (render del servidor) queda la ruta. */
export const textoEnlace = (origen: string, token: string) => urlReserva(origen, token).replace(/^[a-z][a-z\d+.-]*:\/\//i, "");

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** "jueves 19/11/2026" a partir de "YYYY-MM-DD". */
export function rotuloFecha(fecha: string): string {
  const [y, m, d] = fecha.split("-").map(Number);
  const dia = DIAS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${dia} ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
}
