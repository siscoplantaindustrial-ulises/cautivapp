import type { BarTheme } from "../types";

/**
 * Two climas, like the bar itself (docs/diseno.md):
 * almacén paper at noon, quebracho wood under amber light at night.
 * `ornament` is the punzó of the guarda pampa (decorative, non-text).
 */
export const theme = {
  colores: {
    noche: {
      bg: "#2A1A12", // quebracho
      surface: "#3A2619",
      text: "#EBDDC3",
      "text-muted": "#C9B08A",
      primary: "#E3A23A", // ámbar
      "on-primary": "#2A1A12",
      danger: "#E86D64",
      success: "#6FBF8F",
      info: "#74ACDF",
      ornament: "#D4483B", // punzó, raised for night
    },
    dia: {
      bg: "#EBDDC3", // papel
      surface: "#F6EEDC",
      text: "#2A1A12",
      "text-muted": "#6B5443",
      primary: "#2A1A12",
      "on-primary": "#EBDDC3",
      danger: "#A92C25",
      success: "#2C6449",
      info: "#285F8F",
      ornament: "#A3221B", // punzó
    },
  },
  // Default until the tenant configuration exists (ADR-005).
  horario: { dia: "07:00", noche: "19:00" },
} satisfies BarTheme;
