import { v } from "convex/values";
import { accessError, MESSAGES } from "./_lib/errors";
import { assertCanGrant, assertNotHigher, validPermisos } from "./_lib/manage";
import { deny } from "./_lib/permissions";
import { authMutation, authQuery } from "./_lib/wrappers";

/**
 * Role management (ADR-007, E6, R3). Needs `users.manage`. The system role
 * `dueno` is not editable. Editing a role is a modification, so rule 3 (a role
 * with permissions the actor lacks) and rule 1 (new permissions) apply.
 */

const CLAVE = /^[a-z][a-z0-9_-]{1,31}$/;

function validNombre(raw: string): string {
  const nombre = raw.trim();
  if (nombre === "" || nombre.length > 60) throw accessError("INVALID_INPUT");
  return nombre;
}

export const list = authQuery({
  args: {},
  permission: "users.manage",
  handler: async (ctx) =>
    (await ctx.db.query("roles").collect()).map((r) => ({
      roleId: r._id,
      clave: r.clave,
      nombre: r.nombre,
      permisos: r.permisos,
      sistema: r.sistema,
    })),
});

export const create = authMutation({
  args: { clave: v.string(), nombre: v.string(), permisos: v.array(v.string()) },
  permission: "users.manage",
  handler: async (ctx, args) => {
    if (!CLAVE.test(args.clave)) throw accessError("INVALID_INPUT");
    const nombre = validNombre(args.nombre);
    const permisos = validPermisos(args.permisos);
    assertCanGrant(ctx, permisos);
    const existing = await ctx.db
      .query("roles")
      .withIndex("by_clave", (q) => q.eq("clave", args.clave))
      .first();
    if (existing !== null) throw accessError("CONFLICT");
    await ctx.db.insert("roles", { clave: args.clave, nombre, permisos, sistema: false });
    return null;
  },
});

export const update = authMutation({
  args: {
    roleId: v.id("roles"),
    nombre: v.optional(v.string()),
    permisos: v.optional(v.array(v.string())),
  },
  permission: "users.manage",
  handler: async (ctx, args) => {
    if (args.nombre === undefined && args.permisos === undefined) {
      throw accessError("INVALID_INPUT");
    }
    const nombre = args.nombre === undefined ? undefined : validNombre(args.nombre);
    const permisos = args.permisos === undefined ? undefined : validPermisos(args.permisos);
    const role = await ctx.db.get(args.roleId);
    if (role === null) throw accessError("NOT_FOUND");
    if (role.sistema) deny(ctx, "system_role", MESSAGES.systemRole, { targetId: role._id });
    assertNotHigher(ctx, role.permisos, role._id);
    if (permisos !== undefined) assertCanGrant(ctx, permisos);
    await ctx.db.patch(role._id, {
      ...(nombre === undefined ? {} : { nombre }),
      ...(permisos === undefined ? {} : { permisos }),
    });
    return null;
  },
});
