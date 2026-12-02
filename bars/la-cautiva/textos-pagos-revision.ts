import type { CodigoRevision } from "@/convex/_lib/pagos";

/** panel-mobile-y-pagos S3: what staff read for each review code of a payment (one short sentence). */
export const textosRevision: Record<CodigoRevision, { titulo: string; explicacion: string }> = {
  monto_invalido: {
    titulo: "Monto inválido",
    explicacion: "Mercado Pago informó un monto inválido para este pago. Revisalo en Mercado Pago y marcalo como solucionado.",
  },
  moneda: {
    titulo: "Moneda distinta",
    explicacion: "Mercado Pago cobró en una moneda que no es pesos. Revisá el cobro en Mercado Pago y marcalo como solucionado.",
  },
  monto_distinto: {
    titulo: "Monto distinto",
    explicacion: "Mercado Pago cobró un monto distinto al del pedido. Revisá la diferencia, devolvé lo que sobre y marcalo como solucionado.",
  },
  devolucion_externa: {
    titulo: "Devuelto fuera de la app",
    explicacion: "Este pago se devolvió desde Mercado Pago y no desde la app. Revisá que el pedido esté bien y marcalo como solucionado.",
  },
  estado_desconocido: {
    titulo: "Estado desconocido",
    explicacion: "Mercado Pago informó un estado que la app no conoce. Revisá el pago en Mercado Pago y marcalo como solucionado.",
  },
  estado_invalido: {
    titulo: "Estado que no corresponde",
    explicacion: "Mercado Pago informó un estado que no corresponde a este pago. Revisalo en Mercado Pago y marcalo como solucionado.",
  },
  pago_duplicado: {
    titulo: "Pago duplicado",
    explicacion: "Mercado Pago cobró dos veces este pedido. Devolvé el pago repetido y marcalo como solucionado.",
  },
  intento_cerrado: {
    titulo: "Cobro tardío",
    explicacion: "Mercado Pago cobró un pago que ya estaba vencido o cancelado. Devolvé el cobro si el pedido no sale y marcalo como solucionado.",
  },
  intento_con_otro_pago: {
    titulo: "Segundo cobro",
    explicacion: "Mercado Pago cobró otro pago para el mismo intento. Devolvé el que sobre y marcalo como solucionado.",
  },
  pedido_cancelado: {
    titulo: "Pedido cancelado",
    explicacion: "Mercado Pago cobró un pedido que ya estaba cancelado. Devolvé el pago y marcalo como solucionado.",
  },
  pedido_al_retirar: {
    titulo: "Pedido a pagar al retirar",
    explicacion: "Se cobró online un pedido que se paga al retirar. Devolvé el pago y marcalo como solucionado.",
  },
};

/** A review whose code is unknown (rows written before codes existed) and whose motivo matches nothing. */
export const revisionGenerica = {
  titulo: "Pago en revisión",
  explicacion: "Hay algo raro con este pago en Mercado Pago. Revisalo y marcalo como solucionado.",
};

/** Old rows (no code): the fragment of the stored motivo that identifies each cause, in match order. */
export const pistasMotivo: readonly (readonly [fragmento: string, codigo: CodigoRevision])[] = [
  ["monto inválido informado", "monto_invalido"],
  ["la moneda del pago no es", "moneda"],
  ["el monto no coincide", "monto_distinto"],
  ["sin una devolución de la app", "devolucion_externa"],
  ["sin correspondencia", "estado_desconocido"],
  ["no es válido para un pago", "estado_invalido"],
  ["pago duplicado", "pago_duplicado"],
  ["aprobado sobre un intento cerrado", "intento_cerrado"],
  ["aprobado sobre un intento con otro pago", "intento_con_otro_pago"],
  ["aprobado sobre un pedido cancelado", "pedido_cancelado"],
  ["aprobado sobre un pedido que se cobra al retirar", "pedido_al_retirar"],
];

export const textosPagosRevision = {
  solucionar: "Marcar como solucionado",
  motivoEtiqueta: "¿Cómo se solucionó? (motivo corto)",
  motivoAyuda: "Ej.: Devolví el pago repetido",
  confirmar: "Confirmar",
  volver: "Volver",
  hecho: "Revisión resuelta.",
  detalle: "Detalle técnico",
};
