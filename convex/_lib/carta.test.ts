import { describe, expect, it } from "vitest";
import { calcularAumento } from "./aumento";
import { DEFAULT_CONFIGURACION, DEFAULT_SECTORES } from "./configuracion";
import { SIN_VENCIMIENTO, estaDisponible, proximoCierre } from "./tiempo";
import { productoTieneVentas, setVentasOverrideForTest } from "./ventas";

const BA = "America/Argentina/Buenos_Aires";
const at = (iso: string) => Date.parse(iso);

describe("L2: defaults of configuracion", () => {
  it("are the bar's decided values", () => {
    expect(DEFAULT_CONFIGURACION).toEqual({
      zonaHoraria: BA,
      moneda: "ARS",
      redondeoCentavos: 1000,
      cierreDia: "04:00",
      demoraMinutos: 20,
    });
    expect(DEFAULT_SECTORES).toEqual(["cocina", "parrilla", "barra"]);
  });
});

describe("S5/R6: next closing of the bar's day", () => {
  it("evening: expires at 04:00 the next calendar day (across midnight)", () => {
    expect(proximoCierre(at("2025-06-10T21:00:00-03:00"), BA, "04:00")).toBe(at("2025-06-11T04:00:00-03:00"));
  });
  it("after midnight but before 04:00: expires the same calendar day at 04:00", () => {
    expect(proximoCierre(at("2025-06-11T02:00:00-03:00"), BA, "04:00")).toBe(at("2025-06-11T04:00:00-03:00"));
  });
  it("04:00 boundary: one ms before closes at 04:00; exactly at 04:00 closes the next day", () => {
    expect(proximoCierre(at("2025-06-11T04:00:00-03:00") - 1, BA, "04:00")).toBe(at("2025-06-11T04:00:00-03:00"));
    expect(proximoCierre(at("2025-06-11T04:00:00-03:00"), BA, "04:00")).toBe(at("2025-06-12T04:00:00-03:00"));
  });
  it("uses the bar's zone, not the server's (UTC midnight is 21:00 in Buenos Aires)", () => {
    expect(proximoCierre(at("2025-06-11T00:00:00Z"), BA, "04:00")).toBe(at("2025-06-11T07:00:00Z"));
  });
  it("follows daylight saving of other zones", () => {
    expect(proximoCierre(at("2025-03-29T12:00:00Z"), "Europe/Madrid", "04:00")).toBe(at("2025-03-30T04:00:00+02:00"));
  });
  it("honours a custom closing time", () => {
    expect(proximoCierre(at("2025-06-10T21:00:00-03:00"), BA, "05:30")).toBe(at("2025-06-11T05:30:00-03:00"));
  });
});

describe("S5: availability helper", () => {
  const now = at("2025-06-11T10:00:00Z");
  it("is available when agotadoHasta is unset, in the past or exactly now", () => {
    expect(estaDisponible({}, now)).toBe(true);
    expect(estaDisponible({ agotadoHasta: now - 1 }, now)).toBe(true);
    expect(estaDisponible({ agotadoHasta: now }, now)).toBe(true);
  });
  it("is unavailable until agotadoHasta, and forever with the 'hasta nuevo aviso' sentinel", () => {
    expect(estaDisponible({ agotadoHasta: now + 1 }, now)).toBe(false);
    expect(estaDisponible({ agotadoHasta: SIN_VENCIMIENTO }, now + 10 * 365 * 86400000)).toBe(false);
  });
});

describe("S6/R2: mass increase rounding (nearest unit, half up)", () => {
  it.each([
    [85000, 12, 1000, 95000],
    [120050, 12, 1000, 134000],
    [5000, 10, 1000, 6000], // 5500 -> .5 rounds up
    [4500, 10, 1000, 5000], // 4950
    [10000, -10, 1000, 9000],
    [5000, -10, 1000, 5000], // 4500 -> .5 rounds up
    [8000, 12.5, 1000, 9000],
    [8333, 12, 1, 9333],
    [1000, -99, 1000, 0],
  ])("precio %i, %f %% , unidad %i -> %i", (precio, pct, unidad, esperado) => {
    expect(calcularAumento(precio, pct, unidad)).toBe(esperado);
  });
});

describe("L3: productoTieneVentas hook", () => {
  // The real lookup over orderItems is tested in convex/orders.test.ts (pedidos-core S24).
  it("a test-only override forces the answer; null restores the orderItems lookup", async () => {
    const sinItems = { db: { query: () => ({ withIndex: () => ({ first: async () => null }) }) } } as never;
    expect(await productoTieneVentas(sinItems, "x" as never)).toBe(false);
    setVentasOverrideForTest(async () => true);
    expect(await productoTieneVentas(sinItems, "x" as never)).toBe(true);
    setVentasOverrideForTest(null);
    expect(await productoTieneVentas(sinItems, "x" as never)).toBe(false);
  });
});
