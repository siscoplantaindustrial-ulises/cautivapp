/**
 * Novedades: what the staff sees once per screen after the last update (mozo, cocina, panel).
 * `permiso`: only for who can use it. Change `VERSION_NOVEDADES` when there is something new to tell.
 */
export const VERSION_NOVEDADES = "2026-12-clave-mesa";

export interface Novedad {
  titulo: string;
  texto: string;
  permiso?: string;
}

export const TEXTOS_NOVEDADES = {
  titulo: "Hay cosas nuevas",
  entendido: "Entendido",
  pantallas: {
    mesas: [
      { titulo: "Los comensales entran solos", texto: "Escanean el QR y listo, aunque nadie haya abierto la mesa: aparece «Ocupada» y te pueden llamar." },
      { titulo: "La cantidad es opcional", texto: "Podés abrir la mesa o atenderla sin decir cuántos son, y cargarlo después." },
      { titulo: "Clave de la mesa", texto: "Con pedidos cargados, un celular nuevo necesita la clave. La ven los que ya están en la mesa y vos, en «Dispositivos»." },
      { titulo: "Sacar un celular", texto: "En la mesa, «Dispositivos» y «Revocar». No vuelve a entrar salvo que toques «Permitir de nuevo»." },
      { titulo: "Al cerrar, la mesa queda en blanco", texto: "Los que estaban dejan de ver la cuenta y los pagos, y se borran los nombres." },
    ],
    mesa: [
      { titulo: "Cobrar en dos toques", texto: "En «Cuenta», tocá el medio de pago y confirmá. Dividir y propina están en «Dividir, propina u otro monto».", permiso: "payments.register" },
      { titulo: "Anular sin escribir", texto: "Elegís el motivo con un toque. Solo «Otro» pide escribir.", permiso: "orders.cancel" },
      { titulo: "¿Se terminó algo?", texto: "Al cargar un pedido, tocá ese botón y después el producto: deja de ofrecerse por hoy.", permiso: "products.availability" },
    ],
    cocina: [
      { titulo: "Listo con un toque", texto: "Tocá el plato y queda listo. Si te equivocaste, tenés unos segundos para «Deshacer»." },
      { titulo: "«Todo listo» ya no pregunta", texto: "Marca la comanda de una vez, y también se puede deshacer." },
      { titulo: "Avisar que se terminó", texto: "«Se terminó», debajo del plato: deja de ofrecerse por hoy.", permiso: "products.availability" },
    ],
    panel: [
      { titulo: "Menú más corto", texto: "Las secciones están agrupadas y ya no aparecen las que todavía no funcionan." },
      { titulo: "Agotado con un toque", texto: "En «Carta», cada plato tiene su interruptor.", permiso: "products.availability" },
      { titulo: "Cambiar un precio más rápido", texto: "En «Carta», tocá el precio, escribí el nuevo y guardá.", permiso: "products.write" },
    ],
  } satisfies Record<string, readonly Novedad[]>,
} as const;
