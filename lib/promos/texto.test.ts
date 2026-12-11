import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { copy } from "@/bars/la-cautiva/copy";
import { ListaPromosHoy } from "@/components/promos/hoy-promos";
import { aplicaTexto, beneficioTexto, ventanaTexto, type PromoPublica } from "./texto";

const t = copy.comensal.hoy.promos;
const base: PromoPublica = { nombre: "Martes", tipo: "porcentaje", valor: 20, alcance: "cuenta", aplicaA: [], horaDesde: "20:00", horaHasta: "23:00" };

describe("S12: texto de las promos de Hoy", () => {
  it("beneficio por tipo", () => {
    expect(beneficioTexto({ tipo: "porcentaje", valor: 20 }, t)).toBe("20 % off");
    expect(beneficioTexto({ tipo: "monto", valor: 50000 }, t)).toBe("$ 500 off");
    expect(beneficioTexto({ tipo: "dosPorUno", valor: 0 }, t)).toBe("2x1: la 2.ª sale gratis");
  });
  it("la libre muestra el monto por persona, no un descuento", () => {
    expect(beneficioTexto({ tipo: "libre", valor: 1500000 }, t)).toBe("$ 15.000 por persona");
  });
  it("la lista de Hoy muestra la libre con su monto por persona y sus productos, sin acción para cargarla", () => {
    const html = renderToStaticMarkup(createElement(ListaPromosHoy, { promos: [{ ...base, nombre: "Pizza libre", tipo: "libre", valor: 1500000, alcance: "categoria", aplicaA: ["Pizzas", "Empanadas"] }], textos: t }));
    for (const s of ["Pizza libre", "$ 15.000 por persona", "Pizzas y Empanadas", "de 20 a 23 h"]) expect(html).toContain(s);
    expect(html).not.toContain("off");
    expect(html).not.toMatch(/<button|<a |<input/);
  });
  it("a qué aplica por alcance", () => {
    expect(aplicaTexto({ alcance: "cuenta", aplicaA: [] }, t)).toBe("toda la cuenta");
    expect(aplicaTexto({ alcance: "producto", aplicaA: ["IPA"] }, t)).toBe("IPA");
    expect(aplicaTexto({ alcance: "categoria", aplicaA: ["Cervezas", "Postres"] }, t)).toBe("Cervezas y Postres");
    expect(aplicaTexto({ alcance: "producto", aplicaA: ["A", "B", "C"] }, t)).toBe("A, B y C");
  });
  it("ventana horaria", () => {
    expect(ventanaTexto({ horaDesde: "20:00", horaHasta: "23:00" }, t)).toBe("de 20 a 23 h");
    expect(ventanaTexto({ horaDesde: "08:30", horaHasta: "11:15" }, t)).toBe("de 8:30 a 11:15 h");
  });
  it("la lista muestra nombre, beneficio, alcance, franja y 'solo en el salón'", () => {
    const html = renderToStaticMarkup(createElement(ListaPromosHoy, { promos: [{ ...base, tipo: "dosPorUno", alcance: "producto", aplicaA: ["IPA"] }], textos: t }));
    for (const s of ["Martes", "2x1: la 2.ª sale gratis", "IPA", "de 20 a 23 h", "solo en el salón"]) expect(html).toContain(s);
    expect(html).not.toContain("Hoy no hay promos cargadas.");
  });
  it("sin promos muestra el vacío existente", () => {
    expect(renderToStaticMarkup(createElement(ListaPromosHoy, { promos: [], textos: t }))).toContain("Hoy no hay promos cargadas.");
  });
});
