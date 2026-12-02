import { describe, expect, it } from "vitest";
import { rangoDeFechas } from "./rango";

const BA = "America/Argentina/Buenos_Aires"; // UTC-3, no DST

describe("rangoDeFechas", () => {
  it("covers the whole local day of the bar's zone, both ends inclusive", () => {
    const r = rangoDeFechas("2025-03-10", "2025-03-10", BA);
    expect(r.desde).toBe(Date.UTC(2025, 2, 10, 3, 0, 0));
    expect(r.hasta).toBe(Date.UTC(2025, 2, 11, 3, 0, 0) - 1);
    expect(r.invalido).toBe(false);
  });

  it("uses the zone, not UTC or the device", () => {
    const tokio = rangoDeFechas("2025-03-10", undefined, "Asia/Tokyo");
    expect(tokio.desde).toBe(Date.UTC(2025, 2, 9, 15, 0, 0));
    expect(rangoDeFechas("2025-03-10", undefined, "UTC").desde).toBe(Date.UTC(2025, 2, 10));
  });

  it("leaves an empty end open", () => {
    expect(rangoDeFechas("", "", BA)).toEqual({ invalido: false });
    const soloHasta = rangoDeFechas(undefined, "2025-03-10", BA);
    expect(soloHasta.desde).toBeUndefined();
    expect(soloHasta.hasta).toBe(Date.UTC(2025, 2, 11, 3) - 1);
  });

  it("ignores malformed or impossible days", () => {
    expect(rangoDeFechas("10/03/2025", "2025-02-30", BA)).toEqual({ invalido: false });
  });

  it("handles month and year rollovers for the end of the day", () => {
    expect(rangoDeFechas(undefined, "2025-12-31", "UTC").hasta).toBe(Date.UTC(2026, 0, 1) - 1);
    expect(rangoDeFechas(undefined, "2024-02-29", "UTC").hasta).toBe(Date.UTC(2024, 2, 1) - 1);
  });

  it("follows daylight saving: the day is 23h long when the clocks jump", () => {
    const r = rangoDeFechas("2025-03-09", "2025-03-09", "America/New_York");
    expect(r.desde).toBe(Date.UTC(2025, 2, 9, 5));
    expect(r.hasta! - r.desde! + 1).toBe(23 * 3600 * 1000);
  });

  it("flags a reversed range", () => {
    expect(rangoDeFechas("2025-03-11", "2025-03-10", BA).invalido).toBe(true);
    expect(rangoDeFechas("2025-03-10", "2025-03-11", BA).invalido).toBe(false);
  });
});
