import { describe, expect, it } from "vitest";
import { repartirBarra, sumaDelResto, PRINCIPALES, MAX_PRINCIPALES } from "./barra";

const item = (href: string, disponible = true) => ({ label: href, href, disponible });
const todos = [
  "/panel/salon", "/panel/pedidos", "/panel/viandas", "/panel/pagos", "/panel/carta", "/panel/qr",
].map((h) => item(h));

describe("repartirBarra", () => {
  it("puts the 4 main tabs in order and the rest in Más", () => {
    const { principales, resto } = repartirBarra(todos);
    expect(PRINCIPALES).toHaveLength(MAX_PRINCIPALES);
    expect(principales.map((i) => i.href)).toEqual(PRINCIPALES);
    expect(resto.map((i) => i.href)).toEqual(["/panel/carta", "/panel/qr"]);
  });
  it("keeps the main order even when the nav lists them differently", () => {
    const { principales } = repartirBarra([todos[3], todos[0], todos[2], todos[1]]);
    expect(principales.map((i) => i.href)).toEqual(PRINCIPALES);
  });
  it("fills with the next visible tabs when a main one is hidden", () => {
    const visibles = todos.filter((i) => i.href !== "/panel/pagos");
    const { principales, resto } = repartirBarra(visibles);
    expect(principales.map((i) => i.href)).toEqual(["/panel/salon", "/panel/pedidos", "/panel/viandas", "/panel/carta"]);
    expect(resto.map((i) => i.href)).toEqual(["/panel/qr"]);
  });
  it("does not fill the bar with screens that do not exist yet", () => {
    const { principales, resto } = repartirBarra([item("/panel/salon"), item("/panel/reservas", false), item("/panel/qr")]);
    expect(principales.map((i) => i.href)).toEqual(["/panel/salon", "/panel/qr"]);
    expect(resto.map((i) => i.href)).toEqual(["/panel/reservas"]);
  });
  it("handles an empty nav", () => {
    expect(repartirBarra([])).toEqual({ principales: [], resto: [] });
  });
});

describe("sumaDelResto", () => {
  const resto = [item("/panel/carta"), item("/panel/qr")];
  it("sums the counters of the tabs inside Más", () => {
    expect(sumaDelResto(resto, { "/panel/carta": 2, "/panel/qr": 3, "/panel/pagos": 50 })).toBe(5);
  });
  it("ignores missing, negative and non finite values", () => {
    expect(sumaDelResto(resto, { "/panel/carta": -4, "/panel/qr": Number.NaN })).toBe(0);
    expect(sumaDelResto(resto, undefined)).toBe(0);
  });
});
