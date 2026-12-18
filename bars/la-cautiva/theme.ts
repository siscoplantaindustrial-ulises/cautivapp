import type { BarTheme } from "../types";

/**
 * Two fixed climas (docs/diseno.md, rediseno-ui S4):
 * `dia` is a flat black room (#0A0A0A background) for every screen, panel, sidebar and kitchen;
 * `noche` is dark quebracho with amber, only for the Portada photo band.
 * `ornament` is the thin brown flourish between sections (decorative, non-text).
 * `accent` is copper for states and details (badges, stars, highlights); `on-accent` is the text on it.
 * `primary` and `accion` are the gold (#DDB03F) of links, prices and action buttons; their text is dark.
 * `barra` is the panel sidebar and its mobile bar (#DDAF3D); `seleccion` is the selected state of buttons,
 * tabs and nav items (#DDB03F). Both take the dark `on-*` text.
 * `tarjeta` is the yellow card (#DDB03F) with black `on-tarjeta` text. Inside a card the palette inverts
 * (app/globals.css, card scope): filled actions and selection go black with gold text, and danger, success
 * and info take the darker `*-tarjeta` variants that read on the yellow.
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
      barra: "#DDAF3D",
      "on-barra": "#1F1511",
      seleccion: "#DDAF3D",
      "on-seleccion": "#1F1511",
      tarjeta: "#2E211A",
      "on-tarjeta": "#EFE4D0",
      "on-tarjeta-muted": "#C4AD8C",
      "danger-tarjeta": "#EC7A70",
      "success-tarjeta": "#6FBF8F",
      "info-tarjeta": "#7DB3E3",
    },
    dia: {
      bg: "#0A0A0A", // negro: fondo de toda la app
      surface: "#1A1714", // superficies sin tarjeta (botones y campos sobre el negro)
      text: "#F3EBDD",
      "text-muted": "#BDB3A3",
      primary: "#DDB03F", // dorado: precios, enlaces y foco
      "on-primary": "#0A0A0A",
      accion: "#DDB03F", // dorado: botones de acción
      "on-accion": "#0A0A0A",
      danger: "#FF8F85",
      success: "#8FD6AA",
      info: "#92C8F0",
      ornament: "#A08466", // gráfico (3:1 o más)
      accent: "#E0A565", // cobre: estados y detalles (insignias, estrellas)
      "on-accent": "#0A0A0A",
      barra: "#DDAF3D", // barra lateral y barra de abajo del panel
      "on-barra": "#0A0A0A",
      seleccion: "#DDB03F", // dorado: botones, pestañas y navegación seleccionados
      "on-seleccion": "#0A0A0A",
      tarjeta: "#DDB03F", // tarjetas amarillas
      "on-tarjeta": "#0A0A0A", // texto negro sobre la tarjeta
      "on-tarjeta-muted": "#3D3A33", // gris oscuro: descripciones y subtítulos sobre la tarjeta (5,6:1)
      "danger-tarjeta": "#741812", // oscurecido para leer sobre la tarjeta amarilla
      "success-tarjeta": "#174A2C",
      "info-tarjeta": "#15396A",
    },
  },
  // The bar's own photos are under public/bars/la-cautiva/fotos/ (credits in CREDITOS.md). bodegon and parrilla stay provisional.
  fotos: {
    portada: "/bars/la-cautiva/fotos/portada-logo.jpg",
    carta: "/bars/la-cautiva/fotos/carta.jpg",
    mesa: "/bars/la-cautiva/fotos/mesa.jpg",
    reservas: "/bars/la-cautiva/fotos/reservas.jpg",
    takeAway: "/bars/la-cautiva/fotos/take-away.jpg",
    bodegon: "/bars/la-cautiva/fotos/bodegon.jpg",
    parrilla: "/bars/la-cautiva/fotos/parrilla.jpg",
  },
  icono: "/bars/la-cautiva/icono-luna.png",
  // Default until the tenant configuration exists (ADR-005).
} satisfies BarTheme;
