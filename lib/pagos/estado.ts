/** S5 S8: pure mapping of the reactive online-payment state to what the customer sees. R2: never reads URL params. */
export type PagoOnline = {
  aprobado: boolean;
  intento: null | { estado: string; checkoutUrl: string | null; falloPreferencia: boolean };
};

export type VistaPago =
  | { tipo: "aprobado" }
  | { tipo: "preparando" }
  | { tipo: "pagar"; checkoutUrl: string }
  | { tipo: "procesando" }
  | { tipo: "no_aprobado" }
  | { tipo: "mp_no_responde" };

export function vistaPagoOnline(p: PagoOnline): VistaPago {
  if (p.aprobado) return { tipo: "aprobado" };
  const i = p.intento;
  if (i === null) return { tipo: "preparando" };
  if (i.falloPreferencia) return { tipo: "mp_no_responde" };
  switch (i.estado) {
    case "created":
      return { tipo: "preparando" };
    case "pending":
      return i.checkoutUrl !== null ? { tipo: "pagar", checkoutUrl: i.checkoutUrl } : { tipo: "preparando" };
    case "rejected":
    case "expired":
    case "cancelled":
      return { tipo: "no_aprobado" };
    default:
      return { tipo: "procesando" };
  }
}

/** "Pagar en el local" is offered while waiting, never while Mercado Pago is processing. */
export const puedePagarEnElLocal = (v: VistaPago): boolean => v.tipo !== "procesando" && v.tipo !== "aprobado";
/** "Intentar de nuevo" after a failed attempt or when Mercado Pago did not answer. */
export const puedeReintentar = (v: VistaPago): boolean => v.tipo === "no_aprobado" || v.tipo === "mp_no_responde";
