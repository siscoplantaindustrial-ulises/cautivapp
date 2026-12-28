import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AccesoProvider } from "@/components/acceso/contexto";
import { ContenidoNovedades, Novedades, novedadesPara } from "./novedades";

const titulos = (p: Parameters<typeof novedadesPara>[0], permisos: string[]) => novedadesPara(p, permisos).map((n) => n.titulo);

describe("novedades del personal", () => {
  it("cada uno ve solo lo que puede usar", () => {
    expect(titulos("panel", [])).toEqual(["Menú más corto"]);
    expect(titulos("panel", ["products.write"])).toContain("Cambiar un precio más rápido");
    expect(titulos("cocina", [])).toHaveLength(2);
    expect(titulos("mesa", [])).toEqual([]);
    expect(titulos("mesa", ["payments.register"])).toEqual(["Cobrar en dos toques"]);
  });
  it("muestra cada novedad y el botón para cerrar", () => {
    const h = renderToStaticMarkup(<ContenidoNovedades novedades={novedadesPara("cocina", [])} alCerrar={() => {}} />);
    expect(h).toContain("Listo con un toque");
    expect(h).toContain("Entendido");
  });
  it("no aparece sin sesión", () => {
    expect(renderToStaticMarkup(<Novedades pantalla="cocina" />)).toBe("");
    expect(renderToStaticMarkup(<AccesoProvider valor={{ nombre: "n", email: "", rolNombre: null, permisos: [] }}><Novedades pantalla="mesa" /></AccesoProvider>)).toBe("");
  });
});
