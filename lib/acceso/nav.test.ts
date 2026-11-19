import { describe, expect, it } from "vitest";
import { bars } from "@/bars";
import { PERMISSIONS } from "@/convex/_lib/catalog";
import { filtrarNav, puedeEntrar } from "./nav";

const items = [
  { label: "Hoy", permiso: undefined },
  { label: "Caja", permiso: "cash.open" as const },
  { label: "Usuarios", permiso: "users.manage" as const },
];

describe("filtrarNav", () => {
  it("keeps items without permission and the ones the user has", () => {
    expect(filtrarNav(items, ["cash.open"]).map((i) => i.label)).toEqual(["Hoy", "Caja"]);
    expect(filtrarNav(items, new Set(["users.manage"])).map((i) => i.label)).toEqual(["Hoy", "Usuarios"]);
  });
  it("hides every gated item without permissions", () => {
    expect(filtrarNav(items, []).map((i) => i.label)).toEqual(["Hoy"]);
  });
});

describe("puedeEntrar", () => {
  const nav = [{ permiso: "cash.open" as const }];
  it("needs the entry permission when declared", () => {
    expect(puedeEntrar(["tables.open"], { requiere: "orders.prepare" })).toBe(false);
    expect(puedeEntrar(["orders.prepare"], { requiere: "orders.prepare" })).toBe(true);
  });
  it("needs at least one visible nav item", () => {
    expect(puedeEntrar([], { nav })).toBe(false);
    expect(puedeEntrar(["cash.open"], { nav })).toBe(true);
  });
  it("lets in an entry without requirements", () => {
    expect(puedeEntrar([], {})).toBe(true);
  });
});

describe("nav of the bar", () => {
  const { copy } = Object.values(bars)[0];
  const todos = [...copy.mozo.nav, ...copy.panel.nav];

  it("every nav permission exists in the catalog", () => {
    for (const item of todos) if (item.permiso) expect(PERMISSIONS).toContain(item.permiso);
  });
  it("Usuarios and Roles need users.manage and are available", () => {
    for (const label of ["Usuarios", "Roles"]) {
      const item = copy.panel.nav.find((i) => i.label === label)!;
      expect(item.permiso).toBe("users.manage");
      expect(item.disponible).toBe(true);
    }
  });
  it("viandas: Viandas is available and gated by orders.read (the daily list)", () => {
    const item = copy.panel.nav.find((i) => i.label === "Viandas")!;
    expect(item).toMatchObject({ href: "/panel/viandas", disponible: true, permiso: "orders.read" });
  });
  it("every panel item is gated by a permission", () => {
    expect(copy.panel.nav.filter((i) => i.permiso === undefined)).toEqual([]);
  });
  it("a cook (orders.read, orders.prepare, products) does not see the owner sections", () => {
    const visibles = filtrarNav(copy.panel.nav, ["products.read", "products.availability", "orders.read", "orders.prepare"]);
    expect(visibles.map((i) => i.label)).toEqual(["Hoy", "Pedidos", "Viandas", "Carta", "QR de la carta", "Stock"]);
  });
});
