import { describe, expect, it } from "vitest";
import { categoriaActiva } from "./categoria-activa";

// Section tops relative to the viewport, in px; `linea` is where the sticky pills end.
describe("categoriaActiva", () => {
  it("is the first category before any section reaches the line", () => {
    expect(categoriaActiva([300, 900, 1500], 80, false)).toBe(0);
  });

  it("is the last section whose top has passed the line", () => {
    expect(categoriaActiva([-700, -50, 600], 80, false)).toBe(1);
  });

  it("counts a section whose top sits exactly on the line", () => {
    expect(categoriaActiva([-400, 80, 700], 80, false)).toBe(1);
  });

  it("is the last category at the bottom of the page, even if its top never reached the line", () => {
    expect(categoriaActiva([-1200, -300, 400], 80, true)).toBe(2);
  });

  it("is null without categories", () => {
    expect(categoriaActiva([], 80, false)).toBeNull();
    expect(categoriaActiva([], 80, true)).toBeNull();
  });
});
