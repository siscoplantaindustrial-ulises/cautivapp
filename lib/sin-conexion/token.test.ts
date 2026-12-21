import { describe, expect, it, vi } from "vitest";
import { esperaMs, tokenConPaciencia } from "./token";

type Pedir = () => Promise<string | null>;
const conRed = { enLinea: () => true, esperar: async () => undefined };

describe("tokenConPaciencia: sin red no es 'sin sesión'", () => {
  it("waits through network failures and returns the token when it comes", async () => {
    const esperar = vi.fn(async () => undefined);
    const pedir = vi.fn<Pedir>().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockRejectedValueOnce({ status: 503 }).mockResolvedValueOnce("token");
    expect(await tokenConPaciencia(pedir, { enLinea: () => true, esperar })).toBe("token");
    expect(esperar.mock.calls).toEqual([[0], [1]]);
  });
  it("a null while the browser is offline is not an answer either", async () => {
    let enLinea = false;
    const pedir = vi.fn<Pedir>().mockResolvedValueOnce(null).mockResolvedValueOnce("token");
    expect(await tokenConPaciencia(pedir, { enLinea: () => enLinea, esperar: async () => void (enLinea = true) })).toBe("token");
  });
  it("a real sign-out still is: null with network, or a 4xx from Clerk", async () => {
    expect(await tokenConPaciencia(async () => null, conRed)).toBeNull();
    expect(await tokenConPaciencia(async () => Promise.reject({ status: 401 }), conRed)).toBeNull();
  });
  it("the wait grows up to 10 s", () => {
    expect([0, 1, 2, 3, 4, 50].map(esperaMs)).toEqual([1000, 2000, 4000, 8000, 10000, 10000]);
  });
});
