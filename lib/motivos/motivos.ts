/** Quick reasons shared by the staff screens. The server still requires a free-form motivo. */

export const OTRO = "Otro";

/** Voiding an item or cancelling a table order (usabilidad-personal S1). */
export const MOTIVOS_ANULAR = ["Error al cargar", "El cliente cambió de idea", "Sin stock", OTRO] as const;
/** Rejecting a take-away order (S2). */
export const MOTIVOS_RECHAZO = ["Sin stock", "Cocina saturada", "Estamos por cerrar", OTRO] as const;
/** Refunding a payment (S3; wired by the pagos screen). */
export const MOTIVOS_DEVOLUCION = ["Plato frío o mal hecho", "Sin stock", "Cobro equivocado", "Pedido cancelado", OTRO] as const;

/** The motivo to send, or null while the choice is incomplete ("Otro" needs text). */
export function resolverMotivo(seleccion: string | null, texto: string): string | null {
  if (seleccion === null) return null;
  if (seleccion !== OTRO) return seleccion;
  const t = texto.trim();
  return t === "" ? null : t;
}
