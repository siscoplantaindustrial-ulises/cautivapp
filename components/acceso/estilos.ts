export { botonPrincipal, botonSecundario, botonSeleccionado } from "@/components/pagina-aviso";

export const botonPeligro =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-danger bg-surface/70 px-5 font-semibold text-danger transition hover:bg-surface active:scale-[0.97] disabled:opacity-50";
export const campo =
  "min-h-12 w-full rounded-xl border border-rule bg-surface px-3.5 text-text font-sans shadow-sm transition-colors placeholder:text-text-muted focus:border-primary focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-primary/25";
export const etiqueta = "flex flex-col gap-1.5 text-sm font-semibold text-text-muted";
export const tarjeta = "papel p-5";
/** Row of secondary buttons repeated in every row of a list: smaller with a mouse, so they fit on one line. */
export const accionesDeFila =
  "flex flex-wrap gap-2 lg:gap-1.5 lg:[&>button]:min-h-10 lg:[&>button]:px-3 lg:[&>button]:text-sm";

/** Neutral pill (counts, tags): cream with a hairline border. */
export const insignia =
  "inline-flex items-center gap-1 rounded-full border border-rule bg-surface px-2.5 py-0.5 text-xs font-semibold text-text-muted";
/** Amber pill for states and details (en preparación, nuevo, destacado). Text is on-accent: 4.5:1 or better. */
export const insigniaAcento =
  "inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-xs font-semibold text-on-accent";
