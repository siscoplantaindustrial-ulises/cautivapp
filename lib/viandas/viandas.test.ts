import { describe, expect, it } from "vitest";
import { armarPedido, cantidadMaxima, diaRotulo, etiquetaEstado, franjaEtiqueta } from "./viandas";

describe("S3: vianda labels", () => {
  it("names each state in the customer's words", () => {
    expect(etiquetaEstado("aceptado")).toBe("Confirmado");
    expect(etiquetaEstado("listo")).toBe("Lista para retirar");
    expect(etiquetaEstado("entregado")).toBe("Retirada");
    expect(etiquetaEstado("cancelado")).toBe("Cancelada");
    expect(etiquetaEstado("otro")).toBe("otro");
  });
  it("labels a franja", () => {
    expect(franjaEtiqueta({ desde: "12:00", hasta: "12:30" })).toBe("12:00–12:30");
  });
});

describe("S6: which day is hoy / mañana", () => {
  // 2025-11-19 15:00 UTC is 12:00 in Buenos Aires.
  const ahora = Date.UTC(2025, 10, 19, 15, 0);
  const zona = "America/Argentina/Buenos_Aires";
  it("tells hoy, mañana and anything else", () => {
    expect(diaRotulo("2025-11-19", ahora, zona)).toBe("Hoy");
    expect(diaRotulo("2025-11-20", ahora, zona)).toBe("Mañana");
    expect(diaRotulo("2025-11-21", ahora, zona)).toBeNull();
  });
  it("uses the bar's calendar, not UTC", () => {
    const tarde = Date.UTC(2025, 10, 20, 1, 0); // 22:00 of the 19th in Buenos Aires
    expect(diaRotulo("2025-11-19", tarde, zona)).toBe("Hoy");
  });
});

describe("S3: quantity bounds", () => {
  it("is 10 at most and never above what is left", () => {
    expect(cantidadMaxima(50)).toBe(10);
    expect(cantidadMaxima(3)).toBe(3);
    expect(cantidadMaxima(0)).toBe(0);
  });
});

describe("S3: pedir args", () => {
  const franja = { desde: "12:00", hasta: "12:30" };
  it("omits guarnición and teléfono when not needed", () => {
    expect(armarPedido({ platoId: "p", guarnicion: "", cantidad: 2, franja, telefono: "  " })).toEqual({
      platoId: "p",
      cantidad: 2,
      franja,
    });
  });
  it("includes them when given", () => {
    expect(armarPedido({ platoId: "p", guarnicion: "puré", cantidad: 1, franja, telefono: " 11 2345 6789 " })).toEqual({
      platoId: "p",
      guarnicion: "puré",
      cantidad: 1,
      franja,
      telefono: "11 2345 6789",
    });
  });
});
