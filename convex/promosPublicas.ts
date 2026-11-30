import type { Doc } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { getConfiguracion } from "./_lib/configuracion";
import { esDiaDePromo } from "./_lib/promos";
import { publicQuery } from "./_lib/wrappers";

/**
 * promos S12 (diner side): the promos that apply today, for the Hoy screen. Public, no account.
 * "Today" is the bar's calendar day in its `zonaHoraria`: `activa`, today inside the validity, today's weekday in
 * `dias`, and usage limit not reached. Decision: it lists ALL of today's promos, including ones whose time window
 * already ended today or has not started, because the card shows the window ("de 20 a 23 h"). Returns the public
 * fields only: no usage counts, staff ids or audit fields.
 */
export const vigentes = publicQuery({
  args: {},
  handler: async (ctx) => {
    const ahora = Date.now();
    const { zonaHoraria } = await getConfiguracion(ctx);
    const activas = await ctx.db
      .query("promos")
      .withIndex("by_estado", (q) => q.eq("estado", "activa"))
      .collect();
    const deHoy = activas
      .filter((p) => p.eliminada !== true)
      .filter((p) => esDiaDePromo(p, ahora, zonaHoraria))
      .filter((p) => p.limiteUsos === undefined || p.usosUsados < p.limiteUsos)
      .sort((a, b) => a.horaDesde.localeCompare(b.horaDesde) || a.creadoEn - b.creadoEn);
    const out = [];
    for (const p of deHoy) out.push(await publica(ctx, p));
    return out;
  },
});

async function publica(ctx: QueryCtx, p: Doc<"promos">) {
  const nombres: string[] = [];
  if (p.alcance === "producto") {
    for (const id of p.productIds ?? []) {
      const prod = await ctx.db.get(id);
      if (prod !== null) nombres.push(prod.nombre);
    }
  } else if (p.alcance === "categoria") {
    for (const id of p.categoryIds ?? []) {
      const cat = await ctx.db.get(id);
      if (cat !== null) nombres.push(cat.nombre);
    }
  }
  return {
    nombre: p.nombre,
    tipo: p.tipo,
    valor: p.valor,
    alcance: p.alcance,
    aplicaA: nombres,
    horaDesde: p.horaDesde,
    horaHasta: p.horaHasta,
  };
}
