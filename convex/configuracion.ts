import { v } from "convex/values";
import { audit } from "./_lib/audit";
import { DEFAULT_CONFIGURACION, getLimitesDescuento, type LimiteRol } from "./_lib/configuracion";
import { accessError } from "./_lib/errors";
import { authMutation, authQuery } from "./_lib/wrappers";

/**
 * descuentos-puntuales T2 (S10): the per-role discount limits, read and saved by the panel
 * (T5 builds the screen). Same permission as the other settings (`settings.manage`).
 */

export const LIMITES_MSG = {
  rol: "Ese rol no existe.",
  repetido: "Cada rol puede figurar una sola vez.",
  porcentaje: "El porcentaje máximo tiene que estar entre 1 y 100.",
  porcentajeDecimales: "El porcentaje máximo admite hasta 2 decimales.",
  monto: "El monto máximo tiene que ser un importe entero mayor a 0.",
} as const;

/** The switch and, for every role of the bar (also those without a limit), its bounds or `null`. */
export const limitesDescuento = authQuery({
  args: {},
  permission: "settings.manage",
  handler: async (ctx) => {
    const { activo, roles } = await getLimitesDescuento(ctx);
    const porRol = new Map(roles.map((l) => [l.rol, l]));
    const todos = await ctx.db.query("roles").collect();
    return {
      activo,
      roles: todos.map((r) => ({
        rol: r.clave,
        nombre: r.nombre,
        porcentajeMax: porRol.get(r.clave)?.porcentajeMax ?? null,
        montoMax: porRol.get(r.clave)?.montoMax ?? null,
      })),
    };
  },
});

/**
 * Saves the switch and replaces the limits of every role. A percentage is 1–100, an amount a whole
 * number of cents above 0; a role may appear once and must exist; entries without bounds are dropped
 * (that role is not limited). Validated before any write. Audited.
 */
export const guardarLimitesDescuento = authMutation({
  args: {
    activo: v.boolean(),
    roles: v.array(v.object({ rol: v.string(), porcentajeMax: v.optional(v.number()), montoMax: v.optional(v.number()) })),
  },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    const existentes = new Set((await ctx.db.query("roles").collect()).map((r) => r.clave));
    const vistos = new Set<string>();
    const roles: LimiteRol[] = [];
    for (const l of args.roles) {
      if (!existentes.has(l.rol)) throw accessError("INVALID_INPUT", LIMITES_MSG.rol);
      if (vistos.has(l.rol)) throw accessError("INVALID_INPUT", LIMITES_MSG.repetido);
      vistos.add(l.rol);
      if (l.porcentajeMax !== undefined && !(l.porcentajeMax >= 1 && l.porcentajeMax <= 100)) {
        throw accessError("INVALID_INPUT", LIMITES_MSG.porcentaje);
      }
      if (l.porcentajeMax !== undefined && Math.abs(l.porcentajeMax * 100 - Math.round(l.porcentajeMax * 100)) > 1e-6) {
        throw accessError("INVALID_INPUT", LIMITES_MSG.porcentajeDecimales);
      }
      if (l.montoMax !== undefined && !(Number.isSafeInteger(l.montoMax) && l.montoMax > 0)) {
        throw accessError("INVALID_INPUT", LIMITES_MSG.monto);
      }
      if (l.porcentajeMax === undefined && l.montoMax === undefined) continue;
      roles.push({ rol: l.rol, porcentajeMax: l.porcentajeMax, montoMax: l.montoMax });
    }
    const antes = await getLimitesDescuento(ctx);
    const limitesDescuento = { activo: args.activo, roles };
    const row = await ctx.db.query("configuracion").first();
    let id;
    if (row === null) id = await ctx.db.insert("configuracion", { ...DEFAULT_CONFIGURACION, limitesDescuento });
    else {
      await ctx.db.patch(row._id, { limitesDescuento });
      id = row._id;
    }
    await audit(ctx, { accion: "configuracion.discountLimits", entidad: "configuracion", id, antes, despues: limitesDescuento });
    return null;
  },
});
