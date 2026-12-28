/**
 * Copy of the kitchen screen added by usabilidad-personal (S4, S5, S6) and blindaje-qa (K7, K8, K10).
 * Kept here because the bar copy (`bars/<bar>/copy.ts`) is owned by another task; move it there
 * if the convention requires it.
 */
export const TEXTOS_COCINA_EXTRA = {
  sectorTodos: "Todos",
  sectorGrupo: "Sector",
  acciones: { empezarTodo: "Empezar todo", todoListo: "Todo listo", empezar: "Empezar" },
  comanda: "Comanda",
  comandas: "comandas",
  marcarListo: "Marcar listo:",
  /** Lo que se acaba de marcar, con su «Deshacer» por unos segundos. */
  deshacer: {
    boton: "Deshacer",
    itemListo: (item: string, lugar: string) => `${item} listo · ${lugar}`,
    comandaLista: (n: number, lugar: string) => `${n === 1 ? "1 ítem listo" : `${n} ítems listos`} · ${lugar}`,
    seTermino: (nombre: string) => `Se terminó: ${nombre}. No se ofrece más por hoy.`,
  },
  seTermino: { boton: "Se terminó", de: (nombre: string) => `Se terminó ${nombre}: dejar de ofrecerlo por hoy`, ya: "Ya no se ofrece" },
  ventana: {
    nombre: "Avisos de cocina",
    abrir: "Abrir ventana de avisos",
    cerrar: "Cerrar ventana de avisos",
    titulo: (n: number) => (n === 1 ? "¡Comanda nueva!" : `¡${n} comandas nuevas!`),
    visto: "Visto",
    abrirCocina: "Ir a cocina",
    sinNuevas: "Sin comandas nuevas",
    enCola: (n: number) => (n === 1 ? "1 comanda en cola" : `${n} comandas en cola`),
    sinConexion: "Sin conexión: no están llegando comandas",
  },
  errorCola: { mensaje: "No pudimos cargar la cola. Revisá la conexión e intentá de nuevo.", reintentar: "Reintentar" },
} as const;
