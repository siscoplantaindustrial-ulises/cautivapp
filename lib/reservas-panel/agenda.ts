/** Reglas puras de la agenda de reservas del panel (docs/features/reservas.md S2 S6 S7 S8, ADR-012): una noche, una ventana, un cupo. */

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

/** Ocupación de la noche: lo que `reservasPanel:agenda` devuelve (`cupo` por noche, `ocupadas` personas). */
export type NocheVista = { cupo: number; ocupadas: number };
export type ResumenNoche = { ocupadas: number; cupo: number; libre: number; porcentaje: number };
export type AccionReserva = "llegada" | "noPresentada" | "cancelar";

/** Día de hoy del bar ("YYYY-MM-DD"), en su zona horaria. */
export function hoyDelBar(ms: number, zona: string): string {
  return fechaDelBar(ms, zona);
}

export function moverDia(fecha: string, dias: number): string {
  return fechaMasDias(fecha, dias);
}

/** Ocupación 0–100 de la noche (para la barra); sin cupo, 0. */
export function porcentajeOcupado(ocupadas: number, cupo: number): number {
  if (cupo <= 0) return 0;
  return Math.min(100, Math.round((ocupadas / cupo) * 100));
}

/** Ocupado / cupo de la noche, con los lugares libres (nunca negativos) y el porcentaje de la barra. */
export function resumenDeNoche(n: NocheVista): ResumenNoche {
  return { ocupadas: n.ocupadas, cupo: n.cupo, libre: Math.max(0, n.cupo - n.ocupadas), porcentaje: porcentajeOcupado(n.ocupadas, n.cupo) };
}

/** Las reservas de la noche por hora elegida; en la misma hora, el orden en que vienen (el de llegada). */
export function ordenarPorHora<R extends Pick<ReservaVista, "hora">>(reservas: readonly R[]): R[] {
  return [...reservas].sort((x, y) => x.hora.localeCompare(y.hora));
}

/**
 * Acciones de una reserva según su estado (S8): confirmada llega o se cancela, y se marca no presentada
 * recién cuando llegó la hora elegida (el servidor lo exige igual); pendiente solo se cancela; el resto es final.
 */
export function accionesDe(r: Pick<ReservaVista, "estado" | "inicioEn">, ahora: number): AccionReserva[] {
  if (r.estado === "confirmada") {
    return ahora >= r.inicioEn ? ["llegada", "noPresentada", "cancelar"] : ["llegada", "cancelar"];
  }
  if (r.estado === "pendiente") return ["cancelar"];
  return [];
}
