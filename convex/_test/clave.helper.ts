import type { Fixture } from "./access.fixture";

/**
 * mesas-y-sesiones R15: the key a diner device types to enter a table with consumption, as someone at the table would tell
 * it. Spread into the arguments of `mesas:solicitar`; empty for a free table.
 */
export async function conClave(f: Pick<Fixture, "t">, qrId: string): Promise<{ clave?: string }> {
  return f.t.run(async (ctx) => {
    const mesa = await ctx.db.query("tables").withIndex("by_qr", (q) => q.eq("qrId", qrId)).first();
    if (mesa === null) return {};
    const sesion = await ctx.db.query("tableSessions").withIndex("by_table_estado", (q) => q.eq("tableId", mesa._id).eq("estado", "abierta")).first();
    return sesion?.clave === undefined ? {} : { clave: sesion.clave };
  });
}
