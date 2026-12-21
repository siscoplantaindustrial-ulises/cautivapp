import { describe, expect, it } from "vitest";
import { agruparPorMesa, esDemorado, haceMinutos, minutosTranscurridos, pedidosNuevos } from "./cola";

const item = (estadoPreparacion: "pendiente" | "en_preparacion" | "listo" | "entregado", anulado = false) => ({
  estadoPreparacion,
  anulado,
  creadoEn: 1_000,
});
const LIMITE = 20 * 60_000;

describe("esDemorado", () => {
  it("justo en el límite no es demorado", () => {
    expect(esDemorado(item("pendiente"), 1_000 + LIMITE, 20)).toBe(false);
  });
  it("un ms después del límite es demorado", () => {
    expect(esDemorado(item("pendiente"), 1_000 + LIMITE + 1, 20)).toBe(true);
    expect(esDemorado(item("en_preparacion"), 1_000 + LIMITE + 1, 20)).toBe(true);
  });
  it("listo, entregado y anulado nunca son demorados", () => {
    const tarde = 1_000 + LIMITE * 10;
    expect(esDemorado(item("listo"), tarde, 20)).toBe(false);
    expect(esDemorado(item("entregado"), tarde, 20)).toBe(false);
    expect(esDemorado(item("pendiente", true), tarde, 20)).toBe(false);
  });
  it("respeta el tiempo configurado", () => {
    expect(esDemorado(item("pendiente"), 1_000 + 5 * 60_000 + 1, 5)).toBe(true);
  });
});

describe("agruparPorMesa", () => {
  const p = (_id: string, sessionId: string | null) => ({ _id, sessionId });
  const ids = (pedidos: ReturnType<typeof p>[]) => agruparPorMesa(pedidos).map((g) => g.pedidos.map((x) => x._id));

  it("junta las comandas de una mesa en el lugar de la más antigua, en orden de llegada", () => {
    expect(ids([p("a", "s1"), p("b", "s2"), p("c", "s1"), p("d", "s2"), p("e", "s1")])).toEqual([
      ["a", "c", "e"],
      ["b", "d"],
    ]);
  });
  it("no junta los pedidos que no son de una mesa", () => {
    expect(ids([p("a", null), p("b", "s1"), p("c", null)])).toEqual([["a"], ["b"], ["c"]]);
  });
  it("sin pedidos no hay grupos", () => {
    expect(agruparPorMesa([])).toEqual([]);
  });
});

describe("minutosTranscurridos", () => {
  it("menos de un minuto es 0 y no baja de 0", () => {
    expect(minutosTranscurridos(0, 59_999)).toBe(0);
    expect(minutosTranscurridos(10_000, 0)).toBe(0);
  });
  it("redondea hacia abajo", () => {
    expect(minutosTranscurridos(0, 60_000)).toBe(1);
    expect(minutosTranscurridos(0, 179_999)).toBe(2);
  });
});

describe("pedidosNuevos", () => {
  it("la primera carga no marca nada", () => {
    expect(pedidosNuevos(null, ["a", "b"])).toEqual([]);
  });
  it("devuelve solo los ids que no estaban", () => {
    expect(pedidosNuevos(new Set(["a"]), ["a", "b", "c"])).toEqual(["b", "c"]);
  });
  it("un pedido que sale de la cola no cuenta", () => {
    expect(pedidosNuevos(new Set(["a", "b"]), ["b"])).toEqual([]);
  });
});

describe("haceMinutos", () => {
  it("menos de una hora: minutos", () => {
    expect(haceMinutos(0)).toBe("hace 0 min");
    expect(haceMinutos(59)).toBe("hace 59 min");
  });
  it("una hora o más: horas y minutos, sin minutos si son 0", () => {
    expect(haceMinutos(60)).toBe("hace 1 h");
    expect(haceMinutos(61)).toBe("hace 1 h 1 min");
    expect(haceMinutos(120)).toBe("hace 2 h");
    expect(haceMinutos(1251)).toBe("hace 20 h 51 min");
  });
});
