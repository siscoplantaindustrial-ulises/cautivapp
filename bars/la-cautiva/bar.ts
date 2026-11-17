import type { BarIdentity } from "../types";

export const bar = {
  id: "la-cautiva",
  nombre: "La Cautiva",
  iniciales: "LC",
  // Assumption (docs do not fix it): the bar operates in Argentina.
  zonaHoraria: "America/Argentina/Buenos_Aires",
  idioma: "es-AR",
  moneda: "ARS",
} satisfies BarIdentity;
