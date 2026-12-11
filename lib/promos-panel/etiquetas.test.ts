import { describe, expect, it } from "vitest";
import { etiquetaDias, etiquetaListaPromo, textoLibre, etiquetaValorPromo, textoEjemplo, textoEtiquetaPromo, usosTexto } from "./etiquetas";

const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

describe("etiquetas de promos", () => {
  it("valor", () => {
    expect(etiquetaValorPromo("porcentaje", 20)).toBe("20 %");
    expect(etiquetaValorPromo("porcentaje", 12.5)).toBe("12,5 %");
    expect(etiquetaValorPromo("monto", 150000)).toBe("$ 1.500");
    expect(etiquetaValorPromo("dosPorUno", 0)).toBe("2x1");
  });
  it("etiqueta de la lista: libre dice el monto por persona; los otros tipos no cambian", () => {
    const tipos = { porcentaje: "Porcentaje", monto: "Monto fijo", dosPorUno: "2x1", libre: "Libre" };
    expect(etiquetaListaPromo(tipos, "{monto} por persona", "libre", 1200000)).toBe("Libre · $ 12.000 por persona");
    expect(etiquetaListaPromo(tipos, "{monto} por persona", "porcentaje", 20)).toBe("Porcentaje · 20 %");
    expect(etiquetaListaPromo(tipos, "{monto} por persona", "monto", 150000)).toBe("Monto fijo · $ 1.500");
    expect(etiquetaListaPromo(tipos, "{monto} por persona", "dosPorUno", 0)).toBe("2x1 · 2x1");
  });
  it("texto con el monto de la libre", () => {
    expect(textoLibre("Cada persona paga {monto}.", 500000)).toBe("Cada persona paga $ 5.000.");
  });
  it("días de lunes a domingo", () => {
    expect(etiquetaDias([0, 2, 5], DIAS)).toBe("Mar, Vie, Dom");
    expect(etiquetaDias([0, 1, 2, 3, 4, 5, 6], DIAS)).toBe(DIAS.join(", "));
  });
  it("usos contra el tope", () => {
    expect(usosTexto(3, 50, "{usados} de {tope}", "{usados} sin tope")).toBe("3 de 50");
    expect(usosTexto(3, null, "{usados} de {tope}", "{usados} sin tope")).toBe("3 sin tope");
  });
  it("etiqueta de la cuenta del personal y ejemplo de vista previa", () => {
    expect(textoEtiquetaPromo("Promo {nombre} −{monto}", { nombre: "Martes", descuento: 25000 })).toBe("Promo Martes −$ 250");
    expect(textoEjemplo("1 unidad: {lista} → {promo}", 100000, 80000)).toBe("1 unidad: $ 1.000 → $ 800");
  });
});
