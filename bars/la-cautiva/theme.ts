import type { BarTheme } from "../types";

/**
 * Two fixed climas (docs/diseno.md, rediseno-ui S4):
 * `dia` is warm almacén paper with a wine primary (diner screens and panel content);
 * `noche` is dark quebracho with amber (staff sidebar and kitchen).
 * `ornament` is the thin brown flourish between sections (decorative, non-text).
 * `accent` is amber for states and details (badges, stars, highlights); `on-accent` is the text on it.
 */
export const theme = {
  colores: {
    noche: {
      bg: "#1F1511", // quebracho
      surface: "#2E211A",
      text: "#EFE4D0",
      "text-muted": "#C4AD8C",
      primary: "#E0A040", // ámbar
      "on-primary": "#1F1511",
      accion: "#9B2F2F", // bordó levantado para madera oscura
      "on-accion": "#F8F1E3",
      danger: "#EC7A70",
      success: "#6FBF8F",
      info: "#7DB3E3",
      ornament: "#B08A5E",
      accent: "#E0A040", // ámbar de lámpara
      "on-accent": "#1F1511",
    },
    dia: {
      bg: "#EDE2CC", // papel
      surface: "#F8F1E3",
      text: "#2A1A12",
      "text-muted": "#6B5443",
      primary: "#6E1F1F", // vino
      "on-primary": "#F8F1E3",
      accion: "#6E1F1F", // bordó: botones y selección activa
      "on-accion": "#F8F1E3",
      danger: "#A3261F",
      success: "#2C6449",
      info: "#285F8F",
      ornament: "#8C6A4A",
      accent: "#935B05", // ámbar tostado: estados y detalles (insignias, estrellas)
      "on-accent": "#FBF5E8",
    },
  },
  // Provisional free-license photos, added under public/bars/la-cautiva/fotos/ (credits in CREDITOS.md).
  fotos: {
    portada: "/bars/la-cautiva/fotos/portada-logo.jpg",
    carta: "/bars/la-cautiva/fotos/carta.jpg",
    bodegon: "/bars/la-cautiva/fotos/bodegon.jpg",
    parrilla: "/bars/la-cautiva/fotos/parrilla.jpg",
  },
  // Default until the tenant configuration exists (ADR-005).
} satisfies BarTheme;
