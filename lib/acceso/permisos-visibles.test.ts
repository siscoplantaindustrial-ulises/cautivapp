import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@/convex/_lib/catalog";
import {
  PERMISOS_SIN_FUNCION,
  alternarPermisoVisible,
  contarPermisosVisibles,
  permisosVisibles,
} from "./permisos-visibles";

describe("permisosVisibles", () => {
  it("hides the permissions of unbuilt features (cupones, caja, puntos, reportes)", () => {
    const visibles = permisosVisibles(PERMISSIONS);
    for (const oculto of ["coupons.redeem", "cash.open", "cash.close", "points.manage", "reports.read"]) {
      expect(visibles).not.toContain(oculto);
      expect(PERMISOS_SIN_FUNCION).toContain(oculto);
    }
  });

  it("keeps every permission of a built feature, in catalog order", () => {
    const visibles = permisosVisibles(PERMISSIONS);
    expect(visibles).toEqual(PERMISSIONS.filter((p) => !PERMISOS_SIN_FUNCION.includes(p)));
    for (const real of ["orders.read", "payments.void", "discounts.approve", "promos.manage", "users.manage"]) {
      expect(visibles).toContain(real);
    }
  });
});

describe("alternarPermisoVisible", () => {
  it("keeps hidden permissions a role already has when toggling a visible one", () => {
    const rol = ["orders.read", "coupons.redeem", "cash.open"];
    expect(alternarPermisoVisible(rol, "orders.create")).toEqual(["orders.read", "orders.create", "coupons.redeem", "cash.open"]);
    expect(alternarPermisoVisible(rol, "orders.read")).toEqual(["coupons.redeem", "cash.open"]);
  });

  it("does not add hidden permissions to a role that lacks them", () => {
    expect(alternarPermisoVisible([], "orders.read")).toEqual(["orders.read"]);
  });
});

describe("contarPermisosVisibles", () => {
  it("counts only what the screen lists", () => {
    expect(contarPermisosVisibles(["orders.read", "coupons.redeem", "cash.close"])).toBe(1);
  });
});
