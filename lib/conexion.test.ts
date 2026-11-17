import { describe, expect, it } from "vitest";
import { GRACIA_MS, hayQueAvisar } from "./conexion";

const base = { navegadorOnline: true, socketConectado: true, algunaVezConecto: true, msDesdeInicio: 60_000 };

describe("hayQueAvisar", () => {
  it("stays quiet while the backend socket is connected", () => {
    expect(hayQueAvisar(base)).toBe(false);
  });

  it("warns as soon as the browser goes offline, even with a stale socket", () => {
    expect(hayQueAvisar({ ...base, navegadorOnline: false })).toBe(true);
  });

  it("warns immediately when an established connection drops", () => {
    expect(hayQueAvisar({ ...base, socketConectado: false })).toBe(true);
  });

  it("gives a first connection 5 seconds before warning", () => {
    const nunca = { ...base, socketConectado: false, algunaVezConecto: false };
    expect(GRACIA_MS).toBe(5000);
    expect(hayQueAvisar({ ...nunca, msDesdeInicio: 4999 })).toBe(false);
    expect(hayQueAvisar({ ...nunca, msDesdeInicio: 5000 })).toBe(true);
  });
});
