import { describe, expect, it } from "vitest";
import { bars } from "@/bars";
import type { Clima, ColorToken } from "@/bars";
import { contrastRatio } from "./contrast";

const TEXT_ON_BACKGROUND: Array<[ColorToken, ColorToken]> = [
  ["text", "bg"],
  ["text", "surface"],
  ["text-muted", "bg"],
  ["text-muted", "surface"],
  ["primary", "bg"],
  ["primary", "surface"],
  ["on-primary", "primary"],
  ["on-accion", "accion"],
  ["danger", "bg"],
  ["danger", "surface"],
  ["success", "bg"],
  ["success", "surface"],
  ["info", "bg"],
  ["info", "surface"],
  ["on-accent", "accent"],
  // Panel sidebar and its bottom bar (barra): the .barra class maps the text there to on-barra.
  ["on-barra", "barra"],
  // Selected state (seleccion): dark text on the gold fill.
  ["on-seleccion", "seleccion"],
  // Yellow cards (tarjeta, app/globals.css card scope): black text on the card, and the inverted fills inside it
  // (action, selection and accent become black with the card color as text).
  ["on-tarjeta", "tarjeta"],
  ["tarjeta", "on-tarjeta"],
  ["danger-tarjeta", "tarjeta"],
  ["success-tarjeta", "tarjeta"],
  ["info-tarjeta", "tarjeta"],
  // Muted text inside a yellow card (descriptions, subtitles, .rotulo).
  ["on-tarjeta-muted", "tarjeta"],
  // A red alert inside a card: text-bg is the card color there, so it reads on the dark red fill.
  ["tarjeta", "danger-tarjeta"],
];

/** Decorative graphics (guarda pampa) and the selected fill only need the WCAG non-text 3:1. */
const GRAPHIC_ON_BACKGROUND: Array<[ColorToken, ColorToken]> = [
  ["ornament", "bg"],
  ["ornament", "surface"],
  ["accent", "bg"],
  ["accent", "surface"],
  // A selected button is a gold fill: it must read apart from the dark bg and from an unselected surface.
  ["seleccion", "bg"],
  ["seleccion", "surface"],
];

describe("contrastRatio", () => {
  it("matches the WCAG reference values", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrastRatio("#FFFFFF", "#FFFFFF")).toBeCloseTo(1, 5);
    expect(contrastRatio("#777777", "#FFFFFF")).toBeCloseTo(4.48, 2);
  });
});

describe.each(Object.entries(bars))("theme of %s", (_id, { theme }) => {
  const climas = Object.keys(theme.colores) as Clima[];

  it.each(climas.flatMap((clima) => TEXT_ON_BACKGROUND.map((pair) => [clima, ...pair] as const)))(
    "%s: %s on %s is above 4.5:1",
    (clima, fg, bg) => {
      const paleta = theme.colores[clima];
      expect(contrastRatio(paleta[fg], paleta[bg])).toBeGreaterThan(4.5);
    },
  );

  it.each(climas.flatMap((clima) => GRAPHIC_ON_BACKGROUND.map((pair) => [clima, ...pair] as const)))(
    "%s: %s on %s is at least 3:1",
    (clima, fg, bg) => {
      const paleta = theme.colores[clima];
      expect(contrastRatio(paleta[fg], paleta[bg])).toBeGreaterThanOrEqual(3);
    },
  );
});
