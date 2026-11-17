import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import { expect } from "vitest";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { modules } from "./modules.helper";
import { testSchema } from "./tenancy.schema";

/** Deployable modules + the non-deployed test functions, added explicitly. */
export const testModules = {
  ...modules,
  "../_test/tenancy.functions.ts": () => import("./tenancy.functions"),
};

const ISSUER = "https://clerk.test";
const identityOf = (sub: string) => ({
  issuer: ISSUER,
  subject: sub,
  tokenIdentifier: `${ISSUER}|${sub}`,
});

export type UserKey =
  | "ownerA"
  | "ownerB"
  | "multi"
  | "deactivated"
  | "invited"
  | "noTenant"
  | "outsider";

const TENANT = {
  zonaHoraria: "America/Argentina/Buenos_Aires",
  moneda: "ARS",
} as const;

/**
 * Two tenants (A, B) created through the internal CLI mutation, with users in
 * every membership state and one order/product/payment per tenant.
 */
export async function setupTwoTenants() {
  const t = convexTest(testSchema, testModules);
  const a = await t.mutation(internal.tenants.admin.createTenant, {
    nombre: "Bar A",
    slug: "bar-a",
    dominios: ["a.example.com"],
    ...TENANT,
  });
  const b = await t.mutation(internal.tenants.admin.createTenant, {
    nombre: "Bar B",
    slug: "bar-b",
    dominios: ["b.example.com"],
    ...TENANT,
  });

  const ids = await t.run(async (ctx) => {
    const db = ctx.db;
    const mozo = async (tenantId: Id<"tenants">) =>
      db.insert("roles", {
        tenantId,
        clave: "mozo",
        nombre: "Mozo",
        permisos: ["orders.read", "orders.write"],
        sistema: false,
      });
    const mozoA = await mozo(a.tenantId);
    const mozoB = await mozo(b.tenantId);

    const user = (key: string, activeTenantId?: Id<"tenants">) =>
      db.insert("users", {
        tokenIdentifier: `${ISSUER}|${key}`,
        email: `${key}@example.com`,
        nombre: key,
        activeTenantId,
      });
    const u = {
      ownerA: await user("ownerA", a.tenantId),
      ownerB: await user("ownerB", b.tenantId),
      multi: await user("multi", a.tenantId),
      deactivated: await user("deactivated", a.tenantId),
      invited: await user("invited", a.tenantId),
      noTenant: await user("noTenant"),
      outsider: await user("outsider", a.tenantId),
    };

    const member = (
      tenantId: Id<"tenants">,
      userId: Id<"users">,
      roleId: Id<"roles">,
      estado: "invitada" | "activa" | "desactivada" = "activa",
      permisosExtra: string[] = [],
    ) => db.insert("memberships", { tenantId, userId, roleId, permisosExtra, estado });
    // Owners carry orders.* as extra permissions: role.permisos ∪ permisosExtra.
    const extra = ["orders.read", "orders.write"];
    await member(a.tenantId, u.ownerA, a.roleId, "activa", extra);
    await member(b.tenantId, u.ownerB, b.roleId, "activa", extra);
    await member(a.tenantId, u.multi, mozoA);
    await member(b.tenantId, u.multi, mozoB);
    await member(a.tenantId, u.deactivated, mozoA, "desactivada");
    await member(a.tenantId, u.invited, mozoA, "invitada");
    await member(a.tenantId, u.noTenant, mozoA);

    const data = async (tenantId: Id<"tenants">, numero: number) => {
      const productId = await db.insert("products", { tenantId, nombre: `p${numero}` });
      const orderId = await db.insert("orders", { tenantId, numero, estado: "abierto" });
      const paymentId = await db.insert("payments", {
        tenantId,
        orderId,
        estado: "pendiente",
      });
      return { productId, orderId, paymentId };
    };
    return { u, a: await data(a.tenantId, 1), b: await data(b.tenantId, 2) };
  });

  const as = (key: UserKey | "ghost") => t.withIdentity(identityOf(key));
  return { t, as, tenants: { a, b }, users: ids.u, a: ids.a, b: ids.b };
}

export type Fixture = Awaited<ReturnType<typeof setupTwoTenants>>;

const ref = {
  query: (name: string) => makeFunctionReference<"query">(`_test/tenancy.functions:${name}`),
  mutation: (name: string) => makeFunctionReference<"mutation">(`_test/tenancy.functions:${name}`),
  action: (name: string) => makeFunctionReference<"action">(`_test/tenancy.functions:${name}`),
};
export const fn = ref;

/** Asserts the call is rejected with `ConvexError({ code })` and nothing else in the payload. */
export async function expectCode(
  promise: Promise<unknown>,
  code: string,
  opts: { leak?: string[] } = {},
) {
  const err = (await promise.then(
    () => undefined,
    (e: unknown) => e,
  )) as { data?: { code?: string } } | undefined;
  expect(err, `expected ${code}, but the call succeeded`).toBeDefined();
  expect(err?.data?.code).toBe(code);
  if (code !== "FORBIDDEN") expect(err?.data).toEqual({ code });
  const text = JSON.stringify(err?.data);
  for (const s of opts.leak ?? []) expect(text).not.toContain(s);
}

/** Every row of the given tables, to assert rejected calls changed nothing. */
export async function snapshot(f: Fixture) {
  return f.t.run(async (ctx) => ({
    orders: await ctx.db.query("orders").collect(),
    items: await ctx.db.query("orderItems").collect(),
    payments: await ctx.db.query("payments").collect(),
    users: await ctx.db.query("users").collect(),
    tenants: await ctx.db.query("tenants").collect(),
  }));
}
