import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ComensalesRapidos } from "@/components/mozo-mesas/comensales-rapidos";
import { Frecuentes } from "./frecuentes";
import { ProductoCargable } from "./producto-cargable";

describe("agilidad del mozo", () => {
  it("abrir mesa: un botón por cantidad, con nombre accesible", () => {
    const h = renderToStaticMarkup(<ComensalesRapidos deshabilitado={false} alElegir={() => {}} />);
    expect(h.match(/<button/g)).toHaveLength(8);
    expect(h).toContain('aria-label="Abrir para 1 comensal"');
    expect(h).toContain('aria-label="Abrir para 4 comensales"');
  });
  it("frecuentes: no dibuja nada sin productos y muestra lo que ya está en la comanda", () => {
    expect(renderToStaticMarkup(<Frecuentes productos={[]} cantidades={new Map()} alElegir={() => {}} />)).toBe("");
    const h = renderToStaticMarkup(<Frecuentes productos={[{ _id: "a", nombre: "IPA" }, { _id: "b", nombre: "Agua" }]} cantidades={new Map([["a", 2]])} alElegir={() => {}} />);
    expect(h).toContain("2 en la comanda");
    expect(h.match(/en la comanda/g)).toHaveLength(1);
  });
  it("el producto muestra cuántos hay en la comanda, y nada con cero", () => {
    const html = (cantidad: number) =>
      renderToStaticMarkup(<ProductoCargable producto={{ nombre: "IPA", precio: 100, disponible: true }} avisoDosPorUno={null} cantidad={cantidad} alElegir={() => {}} />);
    expect(html(3)).toContain("×3");
    expect(html(0)).not.toContain("×");
  });
});
