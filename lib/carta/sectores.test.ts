import { describe, expect, it } from "vitest";
import { sinSector } from "./sectores";

describe("sinSector", () => {
  it("marca el producto sin sectores", () => {
    expect(sinSector({ sectores: [] })).toBe(true);
  });
  it("no marca el producto con al menos un sector", () => {
    expect(sinSector({ sectores: ["a"] })).toBe(false);
    expect(sinSector({ sectores: ["a", "b"] })).toBe(false);
  });
});
