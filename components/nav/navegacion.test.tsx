import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/bars/la-cautiva/copy";
import { AccesoProvider } from "@/components/acceso/contexto";
import { MarcoStaff } from "@/components/staff-marco";
import { agruparNav } from "./navegacion";

vi.mock("next/navigation", () => ({ usePathname: () => "/panel/carta", useRouter: () => ({ push: () => {} }) }));
vi.mock("@/components/conexion/use-aviso-conexion", () => ({ useAvisoConexion: () => false }));

const areas = [
  { titulo: "Panel", href: "/panel", nav: copy.panel.nav },
  { titulo: "Mozo", href: "/mozo", requiere: copy.mozo.permiso, nav: copy.mozo.nav },
  { titulo: "Cocina", href: "/cocina", requiere: copy.cocina.permiso },
];
const marco = (permisos: string[]) =>
  renderToStaticMarkup(
    <AccesoProvider valor={{ nombre: "n", email: "", rolNombre: null, permisos }}>
      <MarcoStaff titulo="Panel" nav={copy.panel.nav} lateral areas={areas} etiquetaAreas={copy.panel.areas} textosMas={copy.panel.mas}>
        x
      </MarcoStaff>
    </AccesoProvider>,
  );

describe("menú del panel", () => {
  it("agrupa las secciones en tres bloques, sin repetir ninguno", () => {
    expect(agruparNav(copy.panel.nav).map((g) => g.grupo)).toEqual(["Hoy se trabaja", "Carta y precios", "Administración"]);
  });
  it("sin grupos queda una sola lista", () => {
    expect(agruparNav(copy.mozo.nav ?? [])).toEqual([{ grupo: undefined, items: copy.mozo.nav }]);
  });
  it("no muestra las secciones que todavía no funcionan", () => {
    const h = marco(["orders.prepare"]);
    for (const i of copy.panel.nav) {
      if (i.disponible) expect(h).toContain(`href="${i.href}"`);
      else expect(h).not.toContain(`>${i.label}<`);
    }
    expect(h).toContain("Administración");
  });
});

describe("selector de áreas", () => {
  it("ofrece solo las áreas permitidas y marca la actual", () => {
    const h = marco(["products.read", "orders.prepare"]);
    expect(h).toContain('aria-label="Cambiar de área"');
    expect(h).toMatch(/href="\/panel"[^>]*aria-current="true"|aria-current="true"[^>]*href="\/panel"/);
    expect(h).toContain('href="/cocina"');
    expect(h).not.toContain('href="/mozo"');
  });
  it("con una sola área no aparece", () => {
    expect(marco(["products.read"])).not.toContain('aria-label="Cambiar de área"');
  });
});
