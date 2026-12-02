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

/**
 * descuentos-puntuales S10 R2: the per-role limit of a discount. Off by default. Kept apart from
 * `DEFAULT_CONFIGURACION` (which is copied into a new settings row): no row or no `limitesDescuento` = off.
 * Roles are keyed by `clave`; a role without an entry, or an entry without bounds, is not limited.
 */
export type LimiteRol = { rol: string; porcentajeMax?: number; montoMax?: number };
export type LimitesDescuento = { activo: boolean; roles: LimiteRol[] };
export const DEFAULT_LIMITES_DESCUENTO: LimitesDescuento = { activo: false, roles: [] };

/** A stored bound is used only when valid: percentage in 1–100, amount a positive whole number of cents. */
export function limiteValido(l: LimiteRol): LimiteRol {
  const out: LimiteRol = { rol: l.rol };
  if (l.porcentajeMax !== undefined && l.porcentajeMax >= 1 && l.porcentajeMax <= 100) out.porcentajeMax = l.porcentajeMax;
  if (l.montoMax !== undefined && Number.isSafeInteger(l.montoMax) && l.montoMax > 0) out.montoMax = l.montoMax;
  return out;
}

export async function getLimitesDescuento(ctx: { db: DatabaseReader }): Promise<LimitesDescuento> {
  const stored = (await ctx.db.query("configuracion").first())?.limitesDescuento;
  if (stored === undefined) return { activo: DEFAULT_LIMITES_DESCUENTO.activo, roles: [] };
  return { activo: stored.activo, roles: stored.roles.map(limiteValido) };
}
