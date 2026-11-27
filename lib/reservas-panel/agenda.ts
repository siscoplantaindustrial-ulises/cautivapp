/** Reglas puras de la agenda de reservas del panel (docs/features/reservas.md S2 S6 S7 S8, ADR-012). */

import { fechaDelBar, fechaMasDias } from "@/convex/_lib/viandas";

export type EstadoReserva = "pendiente" | "confirmada" | "rechazada" | "cancelada" | "finalizada" | "no_presentada";

/** Lo que `reservasPanel:agenda` devuelve por reserva (sin el token del enlace). */
export type ReservaVista = {
  id: string;
  hora: string;
  inicioEn: number;
  personas: number;
  nombre: string;
  telefono: string;
  observaciones: string | null;
  estado: string;
};

export type FranjaVista = { hora: string; cupo: number; ocupadas: number };
export type GrupoFranja<R extends ReservaVista = ReservaVista> = {
  hora: string;
  /** `null` si la hora ya no es una franja configurada (había reservas). */
  cupo: number | null;
  ocupadas: number;
  libre: number | null;
  reservas: R[];
};
export type AccionReserva = "llegada" | "noPresentada" | "cancelar";

/** Día de hoy del bar ("YYYY-MM-DD"), en su zona horaria. */
export function hoyDelBar(ms: number, zona: string): string {
  return fechaDelBar(ms, zona);
}

export function moverDia(fecha: string, dias: number): string {
  return fechaMasDias(fecha, dias);
}

/** Ocupación 0–100 de una franja (para la barra); sin cupo, 0. */
export function porcentajeOcupado(ocupadas: number, cupo: number): number {
  if (cupo <= 0) return 0;
  return Math.min(100, Math.round((ocupadas / cupo) * 100));
}

/** Una fila por franja (también las vacías), con sus reservas; una hora sin franja va aparte, sin cupo. Ordenado por hora. */
export function agruparPorFranja<R extends ReservaVista>(franjas: readonly FranjaVista[], reservas: readonly R[]): GrupoFranja<R>[] {
  const grupos = new Map<string, GrupoFranja<R>>();
  for (const f of franjas) {
    grupos.set(f.hora, { hora: f.hora, cupo: f.cupo, ocupadas: f.ocupadas, libre: Math.max(0, f.cupo - f.ocupadas), reservas: [] });
  }
  for (const r of reservas) {
    const g = grupos.get(r.hora) ?? { hora: r.hora, cupo: null, ocupadas: 0, libre: null, reservas: [] };
    g.reservas.push(r);
    grupos.set(r.hora, g);
  }
  return [...grupos.values()].sort((a, b) => a.hora.localeCompare(b.hora));
}

/**
 * Acciones de una reserva según su estado (S8): confirmada llega o se cancela, y se marca no presentada
 * recién cuando la franja empezó (el servidor lo exige igual); pendiente solo se cancela; el resto es final.
 */
export function accionesDe(r: Pick<ReservaVista, "estado" | "inicioEn">, ahora: number): AccionReserva[] {
  if (r.estado === "confirmada") {
    return ahora >= r.inicioEn ? ["llegada", "noPresentada", "cancelar"] : ["llegada", "cancelar"];
  }
  if (r.estado === "pendiente") return ["cancelar"];
  return [];
}
