/**
 * Novedades: what the staff sees once per screen after the update of December 2026 (mozo, cocina, panel).
 * `permiso`: only for who can use it. Change `VERSION_NOVEDADES` when there is something new to tell.
 */
export const VERSION_NOVEDADES = "2026-12";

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
      { titulo: "Cargar pedido, directo", texto: "Cada mesa ocupada tiene su botón «Cargar pedido».", permiso: "orders.create" },
      { titulo: "Abrir mesa con un toque", texto: "Elegí una mesa libre y tocá cuántos son: se abre y pasás a cargar.", permiso: "tables.open" },
      { titulo: "Referencia de la mesa", texto: "Al abrirla podés anotar algo para ubicarla, como «Cordero».", permiso: "tables.open" },
      { titulo: "Funciona sin internet", texto: "Abrís mesas y cargás igual. Sale solo cuando vuelve la conexión: no lo cargues de nuevo.", permiso: "orders.create" },
      { titulo: "Listos con número de mesa", texto: "«Listos para entregar» ahora dice a qué mesa va cada pedido.", permiso: "orders.create" },
    ],
    mesa: [
      { titulo: "Categorías y más cargados", texto: "Las categorías quedan arriba. Con el uso aparece «Lo que más cargás».", permiso: "orders.create" },
      { titulo: "Opciones sin perder el lugar", texto: "Al tocar un producto con opciones se abren encima, y la carta queda donde estaba.", permiso: "orders.create" },
      { titulo: "Repetir es un toque", texto: "«Otra» en un ítem o «Repetir la última ronda». Después revisás y enviás.", permiso: "orders.create" },
      { titulo: "Ítem comodín", texto: "En «Cuenta» podés cobrar algo que no está en la carta. No va a cocina.", permiso: "orders.create" },
      { titulo: "Sin internet", texto: "La comanda queda «Por enviar» y sale sola. Si algo se rechaza, aparece en «No salió».", permiso: "orders.create" },
    ],
    cocina: [
      { titulo: "Una tarjeta por mesa", texto: "Las comandas de la misma mesa van juntas, cada una con su hora y sus botones." },
      { titulo: "«Todo listo» es por comanda", texto: "Marca solo esa comanda, no toda la mesa." },
      { titulo: "Comandas que llegan tarde", texto: "Si el mozo estaba sin internet, dice a qué hora la tomó. Puede que ya te la haya avisado." },
    ],
    panel: [
      { titulo: "Mejor en computadora", texto: "Las pantallas del panel aprovechan el ancho: se ve más sin bajar tanto." },
      { titulo: "Ítem comodín en Auditoría", texto: "Lo que el mozo cobra fuera de la carta queda registrado ahí, con quién lo cargó.", permiso: "audit.read" },
    ],
  } satisfies Record<string, readonly Novedad[]>,
} as const;
