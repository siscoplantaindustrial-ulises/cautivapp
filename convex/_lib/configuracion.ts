import type { DatabaseReader } from "../_generated/server";

/**
 * Settings of the bar (L2): the `configuracion` table holds a single row. While no row
 * exists (the settings screen is a later feature), these defaults apply.
 */
export const DEFAULT_CONFIGURACION = {
  zonaHoraria: "America/Argentina/Buenos_Aires",
  moneda: "ARS",
  /** Unit of the mass-increase rounding, in cents ($10). */
  redondeoCentavos: 1000,
  /** End of the bar's day, "HH:MM" in `zonaHoraria`. */
  cierreDia: "04:00",
};

/** Production sectors seeded by default (L2). */
export const DEFAULT_SECTORES = ["cocina", "parrilla", "barra"] as const;

export type Configuracion = typeof DEFAULT_CONFIGURACION;

/** The stored row's settings, or the defaults when there is no row. */
export async function getConfiguracion(ctx: { db: DatabaseReader }): Promise<Configuracion> {
  const row = await ctx.db.query("configuracion").first();
  if (row === null) return { ...DEFAULT_CONFIGURACION };
  return {
    zonaHoraria: row.zonaHoraria,
    moneda: row.moneda,
    redondeoCentavos: row.redondeoCentavos,
    cierreDia: row.cierreDia,
  };
}
