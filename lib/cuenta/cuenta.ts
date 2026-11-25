import type { Cuenta } from "@/convex/_lib/cuenta";

/** cuenta-en-vivo S1 S12: qué líneas muestra el ticket de la cuenta. */
export function vistaCuenta(c: Cuenta) {
  return {
    vacia: c.items.length === 0,
    mostrarDescuentos: c.descuentos > 0,
    /** descuentos-puntuales S9: por línea (mismo orden que `c.items`), qué le sacaron y cuánto queda. */
    items: c.items.map((i) => {
      if (i.anulado) return { conDescuento: false, descuento: 0, neto: 0 };
      return { conDescuento: i.descuento > 0, descuento: i.descuento, neto: i.subtotal - i.descuento };
    }),
    mostrarEnProceso: c.enProceso > 0,
    /** L5: un saldo negativo es crédito de la mesa y se muestra "a favor". */
    aFavor: c.saldo < 0,
    saldoMostrado: Math.abs(c.saldo),
  };
}

/** S10: "Cobrar" solo con `payments.register`, saldo > 0 y ningún pago en proceso. */
export function puedeCobrar(c: Cuenta | null | undefined, permisos: readonly string[]): boolean {
  return !!c && permisos.includes("payments.register") && c.saldo > 0 && c.enProceso === 0;
}
