import { describe, expect, it } from "vitest";
import { climaAutomatico, climaScript, type ClimaConfig } from "./clima";

const config: ClimaConfig = {
  zonaHoraria: "America/Argentina/Buenos_Aires", // UTC-3, no DST
  dia: "07:00",
  noche: "19:00",
};

/** Builds an instant from a UTC wall clock, independent of the machine's TZ. */
const utc = (hhmm: string) => new Date(`2026-11-16T${hhmm}:00Z`);

describe("climaAutomatico", () => {
  it.each([
    ["09:59", "noche"], // 06:59 tenant
    ["10:00", "dia"], // 07:00 tenant: boundary is inclusive
    ["21:59", "dia"], // 18:59 tenant
    ["22:00", "noche"], // 19:00 tenant
    ["03:00", "noche"], // 00:00 tenant
  ] as const)("at %s UTC it is %s", (hhmm, clima) => {
    expect(climaAutomatico(utc(hhmm), config)).toBe(clima);
  });

  it("follows the tenant zone, not the device zone", () => {
    // 23:00 UTC = 20:00 in Buenos Aires (noche) but 08:00 next day in Tokyo (día).
    const instant = utc("23:00");
    expect(climaAutomatico(instant, config)).toBe("noche");
    expect(climaAutomatico(instant, { ...config, zonaHoraria: "Asia/Tokyo" })).toBe("dia");
  });

  it("handles a día window that wraps midnight", () => {
    expect(climaAutomatico(utc("12:00"), { ...config, dia: "20:00", noche: "06:00" })).toBe("noche"); // 09:00
  });
});

describe("climaScript", () => {
  it("sets data-clima before paint from the tenant clock", () => {
    const run = (now: Date) => {
      const attrs: Record<string, string> = {};
      const fakeWindow = {
        document: { documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) } },
        Date: class extends Date {
          constructor() {
            super(now);
          }
        },
      };
      new Function("document", "Date", climaScript(config))(fakeWindow.document, fakeWindow.Date);
      return attrs;
    };
    expect(run(utc("23:00"))).toEqual({ "data-clima": "noche" }); // 20:00 tenant
    expect(run(utc("15:00"))).toEqual({ "data-clima": "dia" }); // 12:00 tenant
  });
});
