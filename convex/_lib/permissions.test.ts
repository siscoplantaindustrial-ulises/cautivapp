import { describe, expect, it } from "vitest";
import { DEFAULT_ROLES, PERMISSIONS, isPermission } from "./catalog";
import { can } from "./permissions";

// docs/arquitectura.md, ## Permisos: the matrix written by hand.
const MATRIX: Record<string, string[]> = {
  mozo: [
    "products.read", "orders.read", "orders.create", "tables.open", "tables.close", "calls.attend",
    "payments.register", "discounts.apply", "coupons.redeem",
  ],
  encargado: [
    "products.read", "products.availability", "orders.read", "orders.create", "orders.cancel",
    "orders.prepare", "tables.open", "tables.close", "calls.attend", "payments.register",
    "payments.refund", "payments.void", "discounts.apply", "discounts.approve", "coupons.redeem", "cash.open",
    "cash.close", "reservations.manage", "quickSales.manage",
  ],
  cocina: ["products.read", "products.availability", "orders.read", "orders.prepare"],
};

describe("S3/S18: permission catalog and default roles", () => {
  it("the catalog is exactly the permissions of the matrix (paired permissions are separate)", () => {
    expect([...PERMISSIONS].sort()).toEqual(
      [
        "products.read", "products.write", "products.availability", "orders.read", "orders.create",
        "orders.cancel", "orders.prepare", "tables.open", "tables.close", "calls.attend",
        "payments.register", "payments.refund", "payments.void", "discounts.apply", "discounts.approve", "coupons.redeem",
        "cash.open", "cash.close", "reservations.manage", "promos.manage", "points.manage", "reports.read",
        "audit.read", "users.manage", "settings.manage", "quickSales.manage",
      ].sort(),
    );
    expect(isPermission("tables.open")).toBe(true);
    expect(isPermission("tables")).toBe(false);
  });

  it("default roles follow the matrix; dueno is a system role with every permission", () => {
    expect(DEFAULT_ROLES.map((r) => r.clave)).toEqual(["mozo", "encargado", "cocina", "dueno"]);
    for (const [clave, permisos] of Object.entries(MATRIX)) {
      const role = DEFAULT_ROLES.find((r) => r.clave === clave)!;
      expect([...role.permisos].sort(), clave).toEqual([...permisos].sort());
      expect(role.sistema, clave).toBe(false);
    }
    const dueno = DEFAULT_ROLES.find((r) => r.clave === "dueno")!;
    expect([...dueno.permisos].sort()).toEqual([...PERMISSIONS].sort());
    expect(dueno.sistema).toBe(true);
  });

  it("S4: can() asks for a permission in the effective set", () => {
    const ctx = { permissions: new Set(["orders.read"]) };
    expect(can(ctx, "orders.read")).toBe(true);
    expect(can(ctx, "products.write")).toBe(false);
  });
});
