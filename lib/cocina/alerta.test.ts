import { describe, expect, it } from "vitest";
import { porAvisar, REINSISTIR_MS } from "./alerta";

const item = (_id: string, estadoPreparacion = "pendiente", anulado = false) => ({ _id, estadoPreparacion, anulado });

describe("porAvisar", () => {
  it("avisa solo lo que tiene algo sin empezar", () => {
    const pedidos = [
      { items: [item("a")] },
      { items: [item("b", "en_preparacion")] },
      { items: [item("c", "listo")] },
      { items: [item("d", "pendiente", true)] },
    ];
    expect(porAvisar(pedidos, new Map(), 0)).toEqual([pedidos[0]]);
  });
  it("calla lo visto y vuelve a avisar si sigue sin empezar", () => {
    const pedidos = [{ items: [item("a")] }];
    const vistos = new Map([["a", 1000]]);
    expect(porAvisar(pedidos, vistos, 1000 + REINSISTIR_MS - 1)).toEqual([]);
    expect(porAvisar(pedidos, vistos, 1000 + REINSISTIR_MS)).toEqual(pedidos);
  });
  it("lo agregado a una comanda ya vista avisa", () => {
    const pedidos = [{ items: [item("a"), item("nuevo")] }];
    expect(porAvisar(pedidos, new Map([["a", 0]]), 1)).toEqual(pedidos);
  });
});
