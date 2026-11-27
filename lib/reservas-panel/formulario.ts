import { ConvexError } from "convex/values";
import { validarHora, type VentanaHoraria } from "@/lib/reservas/reservar";

/** Formulario de reserva telefónica (S6): lo que escribe la persona, como texto. */
export type FormReserva = { fecha: string; hora: string; personas: string; nombre: string; telefono: string; observaciones: string };
export type ValorReserva = { fecha: string; hora: string; personas: number; nombre: string; telefono: string; observaciones?: string };
type Resultado = { ok: true; valor: ValorReserva } | { ok: false; mensaje: string };

/** Una noche cercana con lugar (el servidor no ofrece otra hora: la hora la elige quien reserva). */
export type Alternativa = { fecha: string; libre: number };

const OBSERVACIONES_MAX = 300;

/** Valida lo evidente antes de llamar; el servidor vuelve a validar todo (cupo, ventana de días, horario). */
export function convertirReserva(f: FormReserva, ventana: VentanaHoraria | null): Resultado {
  if (f.fecha.trim() === "") return { ok: false, mensaje: "Elegí una fecha." };
  const errorHora = validarHora(f.hora, ventana);
  if (errorHora !== null) return { ok: false, mensaje: errorHora };
  const personas = /^\d+$/.test(f.personas.trim()) ? Number(f.personas.trim()) : NaN;
  if (!Number.isInteger(personas) || personas < 1 || personas > 40) return { ok: false, mensaje: "Las personas van de 1 a 40." };
  const nombre = f.nombre.trim().replace(/\s+/g, " ");
  if (nombre.length < 2 || nombre.length > 60) return { ok: false, mensaje: "Ingresá un nombre de 2 a 60 caracteres." };
  const telefono = f.telefono.trim();
  if (telefono === "") return { ok: false, mensaje: "Ingresá el teléfono." };
  const observaciones = f.observaciones.trim();
  if ([...observaciones].length > OBSERVACIONES_MAX) {
    return { ok: false, mensaje: `Las observaciones admiten hasta ${OBSERVACIONES_MAX} caracteres.` };
  }
  return {
    ok: true,
    valor: { fecha: f.fecha, hora: f.hora.trim(), personas, nombre, telefono, ...(observaciones === "" ? {} : { observaciones }) },
  };
}

/** Las noches cercanas con lugar que el servidor suma al error "sin cupo" (L14); vacío si no vienen. */
export function alternativasDeError(error: unknown): Alternativa[] {
  if (!(error instanceof ConvexError)) return [];
  const data: unknown = error.data;
  if (typeof data !== "object" || data === null) return [];
  const lista = (data as { alternativas?: unknown }).alternativas;
  if (!Array.isArray(lista)) return [];
  const out: Alternativa[] = [];
  for (const a of lista) {
    if (typeof a !== "object" || a === null) continue;
    const { fecha, libre } = a as Record<string, unknown>;
    if (typeof fecha === "string" && typeof libre === "number") out.push({ fecha, libre });
  }
  return out;
}
