import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AccesoProvider } from "@/components/acceso/contexto";
import { ContenidoNovedades, Novedades, novedadesPara } from "./novedades";

const titulos = (p: Parameters<typeof novedadesPara>[0], permisos: string[]) => novedadesPara(p, permisos).map((n) => n.titulo);

describe("novedades del personal", () => {
  it("cada uno ve solo lo que puede usar", () => {
    expect(titulos("panel", [])).toEqual(["Mejor en computadora"]);
    expect(titulos("panel", ["audit.read"])).toContain("Ítem comodín en Auditoría");
    expect(titulos("cocina", [])).toHaveLength(3);
    expect(titulos("mesa", [])).toEqual([]);
    expect(titulos("mesas", ["tables.open"])).toEqual(["Abrir mesa con un toque", "Referencia de la mesa"]);
  });
  it("muestra cada novedad y el botón para cerrar", () => {
    const h = renderToStaticMarkup(<ContenidoNovedades novedades={novedadesPara("cocina", [])} alCerrar={() => {}} />);
    expect(h).toContain("Una tarjeta por mesa");
    expect(h).toContain("Entendido");
  });
  it("no aparece sin sesión", () => {
    expect(renderToStaticMarkup(<Novedades pantalla="cocina" />)).toBe("");
    expect(renderToStaticMarkup(<AccesoProvider valor={{ nombre: "n", email: "", rolNombre: null, permisos: [] }}><Novedades pantalla="mesa" /></AccesoProvider>)).toBe("");
  });
});
