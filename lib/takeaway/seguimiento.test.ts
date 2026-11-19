import { describe, expect, it } from "vitest";
import { demorado, etiquetaEstado, franjaEtiqueta, retiroEtiqueta } from "./seguimiento";

const BA = "America/Argentina/Buenos_Aires";

describe("S6: tracking labels", () => {
  it("names each state the way the customer reads it", () => {
    expect(etiquetaEstado("pendiente")).toBe("Recibido");
    expect(etiquetaEstado("aceptado")).toBe("Aceptado");
    expect(etiquetaEstado("en_preparacion")).toBe("En preparación");
    expect(etiquetaEstado("listo")).toBe("Listo para retirar");
    expect(etiquetaEstado("entregado")).toBe("Entregado");
    expect(etiquetaEstado("cancelado")).toBe("Cancelado");
  });

  it("L11: late only after retiroEn and while the order is still open", () => {
    expect(demorado("aceptado", 1000, 999)).toBe(false);
    expect(demorado("aceptado", 1000, 1001)).toBe(true);
    expect(demorado("pendiente", 1000, 5000)).toBe(true);
    expect(demorado("en_preparacion", 1000, 5000)).toBe(true);
    for (const e of ["listo", "entregado", "cancelado"]) expect(demorado(e, 1000, 5000)).toBe(false);
    expect(demorado("aceptado", 1000, null)).toBe(false);
  });

  it("formats pickup times on the bar clock", () => {
    const ms = Date.UTC(2025, 2, 10, 1, 5); // 22:05 in Buenos Aires
    expect(franjaEtiqueta(ms, BA)).toBe("22:05");
    expect(retiroEtiqueta(ms, true, BA)).toBe("Lo antes posible · 22:05");
    expect(retiroEtiqueta(ms, false, BA)).toBe("22:05");
  });
});
