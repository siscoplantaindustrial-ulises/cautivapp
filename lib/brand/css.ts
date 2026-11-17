import type { BarTheme, Clima, ColorToken } from "@/bars";

const cssVars = (theme: BarTheme, clima: Clima) =>
  (Object.entries(theme.colores[clima]) as Array<[ColorToken, string]>)
    .map(([token, value]) => `--c-${token}:${value};`)
    .join("");

/**
 * CSS custom properties for both climas. Tailwind's semantic tokens
 * (`bg-bg`, `text-primary`, ...) point to these variables (app/globals.css).
 * Night is the server default; the pre-paint script switches `data-clima`.
 */
export function themeCss(theme: BarTheme): string {
  return [
    `:root,[data-clima="noche"]{${cssVars(theme, "noche")}color-scheme:dark;}`,
    `[data-clima="dia"]{${cssVars(theme, "dia")}color-scheme:light;}`,
  ].join("\n");
}
