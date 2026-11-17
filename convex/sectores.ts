import { ensureDefaultSectors } from "./_lib/sectores";
import { authMutation, authQuery } from "./_lib/wrappers";

/** Production sectors (L2). Products point to these ids, so the panel reads them here. */
export const listar = authQuery({
  args: {},
  permission: "products.read",
  handler: async (ctx) => ctx.db.query("productionSectors").collect(),
});

/** Seeds the default sectors if missing (idempotent) and returns them. */
export const asegurar = authMutation({
  args: {},
  permission: "products.write",
  handler: async (ctx) => {
    await ensureDefaultSectors(ctx);
    return ctx.db.query("productionSectors").collect();
  },
});
