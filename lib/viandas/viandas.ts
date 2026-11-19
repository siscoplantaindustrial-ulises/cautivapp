import { CANTIDAD_MAX, fechaDelBar, fechaMasDias } from "@/convex/_lib/viandas";

export type Franja = { desde: string; hasta: string };

const ESTADOS: Record<string, string> = {
  aceptado: "Confirmado",
  listo: "Lista para retirar",
  entregado: "Retirada",
  cancelado: "Cancelada",
};

/** S3: the order state in the customer's words. */
export const etiquetaEstado = (estado: string): string => ESTADOS[estado] ?? estado;

/** "12:00–12:30". */
export const franjaEtiqueta = (f: Franja): string => `${f.desde}–${f.hasta}`;

/** L20 L21: "Retiro de 12:00 a 14:00 · pedí hasta las 11:00" (the single franja and cierre). */
export function horarioTexto(d: { retiro: Franja; cierre: string; abierto: boolean }): string {
  const retiro = `Retiro de ${d.retiro.desde} a ${d.retiro.hasta}`;
  return d.abierto ? `${retiro} · pedí hasta las ${d.cierre}` : `${retiro} · ya cerraron los pedidos`;
}

/** S6: "Hoy" / "Mañana" against the bar's calendar day; null for any other day. */
export function diaRotulo(fecha: string, ahora: number, zona: string): "Hoy" | "Mañana" | null {
  const hoy = fechaDelBar(ahora, zona);
  if (fecha === hoy) return "Hoy";
  return fecha === fechaMasDias(hoy, 1) ? "Mañana" : null;
}

/** Quantity bound: 1–10 and never more than what is left. */
export const cantidadMaxima = (disponibles: number): number => Math.max(0, Math.min(CANTIDAD_MAX, disponibles));

/** Args of `viandas:pedir`: guarnición and teléfono are left out when empty; the franja is the configured one (server side). */
export function armarPedido<T extends string>(d: {
  platoId: T;
  guarnicion: string;
  cantidad: number;
  telefono: string;
}) {
  const telefono = d.telefono.trim();
  return {
    platoId: d.platoId,
    ...(d.guarnicion === "" ? {} : { guarnicion: d.guarnicion }),
    cantidad: d.cantidad,
    ...(telefono === "" ? {} : { telefono }),
  };
}
