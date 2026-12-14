import { describe, expect, it } from "vitest";
import { DEFAULT_ROLES } from "@/convex/_lib/catalog";
import { PERMISOS_DE_PANEL, rutaDeAterrizaje } from "./aterrizaje";

describe("rutaDeAterrizaje (T5: cada rol cae en lo suyo)", () => {
  it.each(PERMISOS_DE_PANEL)("%s lleva al panel aunque tenga también los de mozo y cocina", (permiso) => {
    expect(rutaDeAterrizaje([permiso])).toBe("/panel");
    expect(rutaDeAterrizaje(["tables.open", "orders.prepare", permiso])).toBe("/panel");
  });

  it("quickSales.manage solo (venta rápida) lleva al panel", () => {
    expect(PERMISOS_DE_PANEL).toContain("quickSales.manage");
    expect(rutaDeAterrizaje(["quickSales.manage"])).toBe("/panel");
  });

  it("tables.open sin permisos de panel lleva a /mozo, aunque también prepare pedidos", () => {
    expect(rutaDeAterrizaje(["tables.open"])).toBe("/mozo");
    expect(rutaDeAterrizaje(["orders.prepare", "tables.open"])).toBe("/mozo");
  });

  it("orders.prepare solo lleva a /cocina", () => {
    expect(rutaDeAterrizaje(["orders.prepare", "orders.read"])).toBe("/cocina");
  });

  it("sin personal (sin permisos, null o indefinido) lleva al inicio del comensal", () => {
    expect(rutaDeAterrizaje([])).toBe("/");
    expect(rutaDeAterrizaje(["products.read", "orders.read"])).toBe("/");
    expect(rutaDeAterrizaje(null)).toBe("/");
    expect(rutaDeAterrizaje(undefined)).toBe("/");
  });

  it("los cuatro roles por defecto caen donde corresponde", () => {
    const destino = Object.fromEntries(
      DEFAULT_ROLES.map((r) => [r.clave, rutaDeAterrizaje(r.permisos)]),
    );
    expect(destino).toEqual({ dueno: "/panel", encargado: "/panel", mozo: "/mozo", cocina: "/cocina" });
  });

  it("acepta un Set", () => {
    expect(rutaDeAterrizaje(new Set(["users.manage"]))).toBe("/panel");
  });
});
