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
  confirmarTodo: {
    pregunta: "¿Marcar todo como listo?",
    todosLosSectores: "Se marcan listos los ítems de todos los sectores de esta comanda (cocina, barra y el resto), no solo los de uno.",
    unSector: "Se marcan listos los ítems de esta comanda en este sector que todavía no lo están.",
    confirmar: "Sí, todo listo",
    cancelar: "No, volver",
  },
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
