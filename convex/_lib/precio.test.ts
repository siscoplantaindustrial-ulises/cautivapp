import { describe, expect, it } from "vitest";
import { calcularPrecio, type GrupoPrecio } from "./precio";

const grupos: GrupoPrecio[] = [
  {
    _id: "punto",
    obligatorio: true,
    minimo: 1,
    maximo: 1,
    opciones: [
      { _id: "jugoso", precioAdicional: 0, activa: true },
      { _id: "cocido", precioAdicional: 0, activa: true },
    ],
  },
  {
    _id: "extras",
    obligatorio: false,
    minimo: 0,
    maximo: 2,
    opciones: [
      { _id: "queso", precioAdicional: 50000, activa: true },
      { _id: "huevo", precioAdicional: 30000, activa: true },
      { _id: "panceta", precioAdicional: 70000, activa: false },
    ],
  },
];

const codigo = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as { data?: { code?: string } }).data?.code;
  }
  return "no error";
};

describe("R3: calcularPrecio, shared by the public carta and the pedido", () => {
  it("base price alone when nothing is chosen, incomplete while a minimum is unmet", () => {
    expect(calcularPrecio(1250000, grupos, [])).toEqual({ total: 1250000, completa: false });
  });

  it("adds every chosen option's precioAdicional and is complete once minimums are met", () => {
    expect(calcularPrecio(1250000, grupos, ["jugoso", "queso", "huevo"])).toEqual({ total: 1330000, completa: true });
  });

  it("a product without groups is complete at its base price", () => {
    expect(calcularPrecio(85000, [], [])).toEqual({ total: 85000, completa: true });
  });

  it("an obligatorio group with minimo 0 still needs one option to be complete", () => {
    const salsa: GrupoPrecio = { _id: "salsa", obligatorio: true, minimo: 0, maximo: 1, opciones: [{ _id: "criolla", precioAdicional: 0, activa: true }] };
    expect(calcularPrecio(85000, [salsa], [])).toEqual({ total: 85000, completa: false });
    expect(calcularPrecio(85000, [salsa], ["criolla"])).toEqual({ total: 85000, completa: true });
  });

  it("rejects more options than a group's maximo", () => {
    expect(codigo(() => calcularPrecio(1250000, grupos, ["jugoso", "cocido"]))).toBe("INVALID_INPUT");
  });

  it("rejects an inactive option, an unknown option and a repeated option", () => {
    expect(codigo(() => calcularPrecio(1250000, grupos, ["jugoso", "panceta"]))).toBe("INVALID_INPUT");
    expect(codigo(() => calcularPrecio(1250000, grupos, ["otro"]))).toBe("INVALID_INPUT");
    expect(codigo(() => calcularPrecio(1250000, grupos, ["queso", "queso"]))).toBe("INVALID_INPUT");
  });
});
