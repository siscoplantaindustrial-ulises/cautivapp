import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { DatabaseReader } from "./_generated/server";
import { audit } from "./_lib/audit";
import { accessError, MESSAGES } from "./_lib/errors";
import { assertCanGrant, assertNotHigher, roleView, validPermisos } from "./_lib/manage";
import { deny, effectivePermissions, rolePermissions } from "./_lib/permissions";
import { authMutation, authQuery } from "./_lib/wrappers";

/**
 * Role management (ADR-007, E6, R3). Needs `users.manage`. The system role
 * `dueno` is not editable. Editing a role is a modification, so rule 3 (a role
 * with permissions the actor lacks) and rule 1 (new permissions) apply.
 */

const CLAVE = /^[a-z][a-z0-9_-]{1,31}$/;

/** Case- and whitespace-insensitive key of a display name. */
const claveNombre = (nombre: string) => nombre.trim().replace(/\s+/g, " ").toLocaleLowerCase("es");

/** Roles share one display name per bar (system roles included): the role picker must not repeat options. */
async function assertNombreLibre(ctx: { db: DatabaseReader }, nombre: string, excluir?: Id<"roles">) {
  const clave = claveNombre(nombre);
  const roles = await ctx.db.query("roles").collect();
  if (roles.some((r) => r._id !== excluir && claveNombre(r.nombre) === clave)) {
    throw accessError("CONFLICT", "Ya existe un rol con ese nombre.");
  }
}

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
      permisos: [...rolePermissions(r)],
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
    await assertNombreLibre(ctx, nombre);
    const existing = await ctx.db
      .query("roles")
      .withIndex("by_clave", (q) => q.eq("clave", args.clave))
      .first();
    if (existing !== null) throw accessError("CONFLICT");
    const id = await ctx.db.insert("roles", { clave: args.clave, nombre, permisos, sistema: false });
    await audit(ctx, {
      accion: "roles.create",
      entidad: "roles",
      id: id,
      antes: null,
      despues: roleView((await ctx.db.get(id))!),
    });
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
    if (nombre !== undefined) await assertNombreLibre(ctx, nombre, role._id);
    assertNotHigher(ctx, rolePermissions(role), role._id);
    // Rule 3 also covers the holders: editing the role changes what they can do.
    // Every estado counts: an invitada can be activated and a desactivada reactivated.
    const holders = await ctx.db
      .query("memberships")
      .withIndex("by_role", (q) => q.eq("roleId", role._id))
      .collect();
    for (const holder of holders) {
      assertNotHigher(ctx, effectivePermissions(role, holder), holder._id);
    }
    if (permisos !== undefined) assertCanGrant(ctx, permisos);
    await ctx.db.patch(role._id, {
      ...(nombre === undefined ? {} : { nombre }),
      ...(permisos === undefined ? {} : { permisos }),
    });
    await audit(ctx, {
      accion: "roles.update",
      entidad: "roles",
      id: role._id,
      antes: roleView(role),
      despues: roleView((await ctx.db.get(role._id))!),
    });
    return null;
  },
});
