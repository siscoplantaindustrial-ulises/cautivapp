import { formatearHora } from "@/lib/listos/hora";

const ESTADOS: Record<string, string> = {
  pendiente: "Recibido",
  aceptado: "Aceptado",
  en_preparacion: "En preparación",
  listo: "Listo para retirar",
  entregado: "Entregado",
  cancelado: "Cancelado",
};

/** S6: the state in the customer's words. */
export const etiquetaEstado = (estado: string): string => ESTADOS[estado] ?? estado;

/**
 * L11: "viene demorado" is decided here against the clock. `ahora` is null until the client
 * has read the time (never read the clock while rendering).
 */
export function demorado(estado: string, retiroEn: number, ahora: number | null): boolean {
  if (ahora === null) return false;
  if (estado === "listo" || estado === "entregado" || estado === "cancelado") return false;
  return ahora > retiroEn;
}

/** "hh:mm" on the bar's clock. */
export const franjaEtiqueta = (ms: number, zona: string): string => formatearHora(ms, zona);

export function retiroEtiqueta(retiroEn: number, loAntesPosible: boolean, zona: string): string {
  const hora = franjaEtiqueta(retiroEn, zona);
  return loAntesPosible ? `Lo antes posible · ${hora}` : hora;
}
