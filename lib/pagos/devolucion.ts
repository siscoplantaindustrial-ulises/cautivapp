import { parsearPesos } from "@/lib/carta/dinero";

/** S7: lo que se puede devolver de un pago: lo cobrado menos lo devuelto o reservado. */
export function restanteDeDevolucion(p: { monto: number; devuelto: number }): number {
  return Math.max(0, p.monto - p.devuelto);
}

/**
 * Pesos que escribe el personal → centavos enteros para `devoluciones:devolver`.
 * `null` si no es un importe válido, es cero o supera lo que queda por devolver.
 */
export function montoDeDevolucion(texto: string, restante: number): number | null {
  const centavos = parsearPesos(texto);
  return centavos === null || centavos <= 0 || centavos > restante ? null : centavos;
}

export const ESTADOS_DEVOLUCION: Record<string, string> = {
  pending: "Pendiente",
  approved: "Devuelta",
  rejected: "Rechazada",
};

export const ESTADOS_PAGO: Record<string, string> = {
  approved: "Cobrado",
  partially_refunded: "Devuelto en parte",
  refunded: "Devuelto",
  created: "Iniciado",
  pending: "Pendiente",
  processing: "Procesando",
  rejected: "Rechazado",
  expired: "Vencido",
  cancelled: "Cancelado",
  annulled: "Anulado",
};

export const MEDIOS_PAGO: Record<string, string> = {
  mercadopago: "Mercado Pago",
  efectivo: "Efectivo",
  transferencia: "Transferencia",
  tarjeta: "Tarjeta",
};
