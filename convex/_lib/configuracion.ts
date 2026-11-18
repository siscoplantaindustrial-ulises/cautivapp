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
  /** cocina-y-barra R4: an item waiting longer than this, in minutes, is late. */
  demoraMinutos: 20,
};

/** Production sectors seeded by default (L2). */
export const DEFAULT_SECTORES = ["cocina", "parrilla", "barra"] as const;

/** cocina-y-barra L4: items whose product has no sector are prepared here. */
export const SECTOR_POR_DEFECTO = "barra";

export type Configuracion = typeof DEFAULT_CONFIGURACION;

/** The stored row's settings, or the defaults when there is no row. */
export async function getConfiguracion(ctx: { db: DatabaseReader }): Promise<Configuracion> {
  const row = await ctx.db.query("configuracion").first();
  if (row === null) return { ...DEFAULT_CONFIGURACION };
  return {
    zonaHoraria: row.zonaHoraria,
    moneda: row.moneda,
    // A zero, negative or fractional unit would break the rounding: use the default.
    redondeoCentavos: Number.isSafeInteger(row.redondeoCentavos) && row.redondeoCentavos > 0 ? row.redondeoCentavos : DEFAULT_CONFIGURACION.redondeoCentavos,
    cierreDia: row.cierreDia,
    demoraMinutos:
      row.demoraMinutos !== undefined && Number.isSafeInteger(row.demoraMinutos) && row.demoraMinutos > 0
        ? row.demoraMinutos
        : DEFAULT_CONFIGURACION.demoraMinutos,
  };
}
