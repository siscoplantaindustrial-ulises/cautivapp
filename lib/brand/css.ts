import type { BarTheme, Clima, ColorToken } from "@/bars";

const cssVars = (theme: BarTheme, clima: Clima) =>
  (Object.entries(theme.colores[clima]) as Array<[ColorToken, string]>)
    .map(([token, value]) => `--c-${token}:${value};`)
    .join("");

/**
 * CSS custom properties for both climas. Tailwind's semantic tokens
 * (`bg-bg`, `text-primary`, ...) point to these variables (app/globals.css).
 * Día is the page default; any element marked `data-clima="noche"` (staff
 * sidebar, kitchen) switches its whole subtree to the night palette.
 */
export function themeCss(theme: BarTheme): string {
  return [
    `:root,[data-clima="dia"]{${cssVars(theme, "dia")}color-scheme:light;}`,
    `[data-clima="noche"]{${cssVars(theme, "noche")}color-scheme:dark;}`,
  ].join("\n");
}
