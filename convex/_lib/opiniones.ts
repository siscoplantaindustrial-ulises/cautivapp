/** Quejas y reseñas: limits shared by the server and the form. */
export const OPINION_MAX = 1000;
/** Anti-flood limit for the whole bar. */
export const OPINIONES_POR_VENTANA = 30;
export const OPINION_VENTANA_MS = 10 * 60_000;

export const OPINIONES_MSG = {
  vacia: "Escribí algo antes de enviar.",
  larga: `El mensaje puede tener hasta ${OPINION_MAX} caracteres.`,
  muchas: "Llegaron muchos mensajes juntos. Probá de nuevo en unos minutos.",
} as const;
