import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import { expect } from "vitest";
import type { Id } from "../_generated/dataModel";
import type { DatabaseWriter } from "../_generated/server";
import { ensureDefaultRoles } from "../_lib/roles";
import { modules } from "./modules.helper";
import { testSchema } from "./access.schema";

/** Deployable modules + the non-deployed test functions, added explicitly. */
export const testModules = {
  ...modules,
  "../_test/access.functions.ts": () => import("./access.functions"),
};

const ISSUER = "https://clerk.test";

export type UserKey = "dueno" | "gestor" | "encargado" | "mozo" | "cocina" | "desactivado" | "sinMembresia";
type RoleKey = "dueno" | "encargado" | "mozo" | "cocina";
const emailOf = (key: string) => `${key}@example.com`;

export const testFn = {
  query: (name: string) => makeFunctionReference<"query">(`_test/access.functions:${name}`),
  mutation: (name: string) => makeFunctionReference<"mutation">(`_test/access.functions:${name}`),
  action: (name: string) => makeFunctionReference<"action">(`_test/access.functions:${name}`),
};

/**
 * Empty bar with the default roles and one user per role:
 * dueno (dueno), encargado, mozo, cocina; plus `gestor` (encargado + extra
 * `users.manage`, so it manages staff without holding every permission),
 * `desactivado` (mozo, deactivated) and `sinMembresia` (a user, no membership).
 */
export async function setup() {
  const t = convexTest(testSchema, testModules);
  const ids = await t.run(async (rawCtx) => {
    const db = rawCtx.db as unknown as DatabaseWriter;
    await ensureDefaultRoles({ db });
    const role = async (clave: RoleKey) => {
      const r = await db.query("roles").withIndex("by_clave", (q) => q.eq("clave", clave)).unique();
      return r!._id;
    };
    const roles = {
      dueno: await role("dueno"),
      encargado: await role("encargado"),
      mozo: await role("mozo"),
      cocina: await role("cocina"),
    };
    const users = {} as Record<UserKey, Id<"users">>;
    const memberships = {} as Record<Exclude<UserKey, "sinMembresia">, Id<"memberships">>;
    const seed = async (
      key: UserKey,
      roleKey?: RoleKey,
      estado: "activa" | "desactivada" = "activa",
      permisosExtra: string[] = [],
    ) => {
      users[key] = await db.insert("users", {
        tokenIdentifier: `${ISSUER}|${key}`,
        email: emailOf(key),
        nombre: key,
      });
      if (roleKey !== undefined) {
        memberships[key as keyof typeof memberships] = await db.insert("memberships", {
          userId: users[key],
          roleId: roles[roleKey],
          permisosExtra,
          estado,
        });
      }
    };
    await seed("dueno", "dueno");
    await seed("gestor", "encargado", "activa", ["users.manage"]);
    await seed("encargado", "encargado");
    await seed("mozo", "mozo");
    await seed("cocina", "cocina");
    await seed("desactivado", "mozo", "desactivada");
    await seed("sinMembresia");
    return { roles, users, memberships };
  });

  /** A signed-in user known to the fixture (verified email, as Clerk reports it). */
  const as = (key: UserKey | "ghost") =>
    t.withIdentity({
      subject: key,
      issuer: ISSUER,
      email: emailOf(key),
      emailVerified: true,
      name: key,
    });
  /** Any Clerk identity, for sign-in scenarios. */
  const asIdentity = (subject: string, claims: { email?: string; emailVerified?: boolean; name?: string }) =>
    t.withIdentity({ subject, issuer: ISSUER, ...claims });

  /** Every row of the access tables and the test table: to prove a rejection changed nothing. */
  const snapshot = () =>
    t.run(async (ctx) => ({
      users: await ctx.db.query("users").collect(),
      memberships: await ctx.db.query("memberships").collect(),
      roles: await ctx.db.query("roles").collect(),
      prices: await ctx.db.query("prices").collect(),
      auditLog: await ctx.db.query("auditLog").collect(),
      configuracion: await ctx.db.query("configuracion").collect(),
      productionSectors: await ctx.db.query("productionSectors").collect(),
      categories: await ctx.db.query("categories").collect(),
      products: await ctx.db.query("products").collect(),
      modifierGroups: await ctx.db.query("modifierGroups").collect(),
      modifierOptions: await ctx.db.query("modifierOptions").collect(),
      orders: await ctx.db.query("orders").collect(),
      orderItems: await ctx.db.query("orderItems").collect(),
      pushSubscriptions: await ctx.db.query("pushSubscriptions").collect(),
      notificationPrefs: await ctx.db.query("notificationPrefs").collect(),
      notificationDeliveries: await ctx.db.query("notificationDeliveries").collect(),
      viandaMenus: await ctx.db.query("viandaMenus").collect(),
      viandaPlatos: await ctx.db.query("viandaPlatos").collect(),
      salonSectors: await ctx.db.query("salonSectors").collect(),
      tables: await ctx.db.query("tables").collect(),
      tableSessions: await ctx.db.query("tableSessions").collect(),
      sessionPersons: await ctx.db.query("sessionPersons").collect(),
      tableAccesses: await ctx.db.query("tableAccesses").collect(),
      payments: await ctx.db.query("payments").collect(),
      waiterCalls: await ctx.db.query("waiterCalls").collect(),
      reservations: await ctx.db.query("reservations").collect(),
      reservationPushSubscriptions: await ctx.db.query("reservationPushSubscriptions").collect(),
    }));

  return { t, as, asIdentity, snapshot, ...ids };
}

export type Fixture = Awaited<ReturnType<typeof setup>>;

/** Asserts a ConvexError with exactly `{ code }` or `{ code, message }`. */
export async function expectError(promise: Promise<unknown>, code: string, message?: string) {
  const error = (await promise.then(
    () => undefined,
    (e: unknown) => e ?? new Error("rejected without a value"),
  )) as { data?: unknown } | undefined;
  expect(error, "expected the call to be rejected").toBeDefined();
  expect(error?.data).toEqual(message === undefined ? { code } : { code, message });
}

/** Rejection with the data unchanged: the shape every R2/R3/R4 test needs. */
/**
 * Asserts the call is rejected with `code` (and `message`) and leaves data unchanged.
 * Prefer a thunk: the "before" snapshot is then taken before the call starts. A promise
 * passed directly has already started, so it is settled into a value right away; otherwise
 * a rejection during the snapshot read would be reported as an unhandled error.
 */
export async function expectRejectedUnchanged(
  f: Fixture,
  call: Promise<unknown> | (() => Promise<unknown>),
  code: string,
  message?: string,
) {
  const started =
    typeof call === "function"
      ? undefined
      : call.then(
          (value) => ({ ok: true as const, value }),
          (error: unknown) => ({ ok: false as const, error }),
        );
  const before = await f.snapshot();
  if (started === undefined) {
    await expectError((call as () => Promise<unknown>)(), code, message);
  } else {
    const result = await started;
    await expectError(result.ok ? Promise.resolve(result.value) : Promise.reject(result.error), code, message);
  }
  expect(await f.snapshot()).toEqual(before);
}

export const MSG = {
  noPermission: "No tenés permiso para esto",
  grant: "No podés otorgar permisos que no tenés.",
  self: "No podés modificar tu propia membresía.",
  higher: "No podés modificar a alguien con más permisos que vos.",
  lastOwner: "Tiene que quedar al menos un dueño activo.",
  systemRole: "El rol Dueño es de sistema y no se puede editar.",
} as const;
