/** cuenta-en-vivo T3: la cuenta como ticket (Mi mesa del comensal y pantalla Mesa del mozo) y el cobro de la mesa. */
export const TEXTOS_CUENTA = {
  titulo: "La cuenta",
  cargando: "Cargando la cuenta…",
  vacia: "Todavía no hay nada en la cuenta.",
  pagado: "Pagado",
  anulado: "Anulado",
  /** descuentos-puntuales S9: marca de descuento en la línea. */
  conDescuento: (monto: string) => `Descuento −${monto}`,
  lineas: {
    consumo: "Consumo",
    descuentos: "Descuentos",
    pagado: "Pagado",
    enProceso: "En proceso",
    saldo: "Saldo",
    aFavor: "A favor",
  },
  pestana: "Cuenta",
  cobrar: {
    boton: "Cobrar la mesa",
  },
} as const;
