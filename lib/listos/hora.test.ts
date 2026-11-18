import { describe, expect, it } from "vitest";
import { formatearHora } from "./hora";

describe("formatearHora", () => {
  it("uses the given zone, not the device's", () => {
    const ms = Date.UTC(2025, 0, 15, 23, 5);
    expect(formatearHora(ms, "America/Argentina/Buenos_Aires")).toBe("20:05");
    expect(formatearHora(ms, "UTC")).toBe("23:05");
  });
  it("renders midnight as 00", () => {
    expect(formatearHora(Date.UTC(2025, 0, 15, 0, 7), "UTC")).toBe("00:07");
  });
});
