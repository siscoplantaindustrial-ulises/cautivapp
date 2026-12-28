import { describe, expect, it } from "vitest";
import { bars } from "@/bars";
import { DEFAULT_ROLES } from "@/convex/_lib/catalog";
import { areasVisibles } from "./areas";

const { copy } = Object.values(bars)[0];
const areas = [
  { titulo: "Panel", href: "/panel", nav: copy.panel.nav },
  { titulo: "Mozo", href: "/mozo", requiere: copy.mozo.permiso, nav: copy.mozo.nav },
  { titulo: "Cocina", href: "/cocina", requiere: copy.cocina.permiso },
];
const de = (clave: string) => areasVisibles(areas, DEFAULT_ROLES.find((r) => r.clave === clave)!.permisos).map((a) => a.titulo);

describe("areasVisibles", () => {
  it("each role switches only between the areas it can open", () => {
    expect(de("dueno")).toEqual(["Panel", "Mozo", "Cocina"]);
    expect(de("encargado")).toEqual(["Panel", "Mozo", "Cocina"]);
    expect(de("mozo")).toEqual(["Panel", "Mozo"]);
    expect(de("cocina")).toEqual(["Panel", "Cocina"]);
  });
  it("with a single area, or a panel with only screens that do not exist yet, there is no switcher", () => {
    expect(areasVisibles(areas, ["orders.prepare"])).toEqual([]);
    expect(areasVisibles(areas, ["orders.prepare", "cash.open"])).toEqual([]);
    expect(areasVisibles(areas, [])).toEqual([]);
  });
});
