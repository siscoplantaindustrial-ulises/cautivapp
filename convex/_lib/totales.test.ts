import { describe, expect, it } from "vitest";
import { allocate } from "./allocate";
import { calcularTotales, montoDescuento, repartirDescuento, repartirDescuentos } from "./totales";

const codigo = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as { data?: { code?: string } }).data?.code;
  }
  return "no error";
};

// Fixed financial cases of docs/testing.md, written by hand. Amounts in cents.
describe("allocate (S12, S20, S22)", () => {
  it("$100,00 entre 3 → 33,34 + 33,33 + 33,33", () => {
    expect(allocate(10000, [1, 1, 1])).toEqual([3334, 3333, 3333]);
  });

  it("$10.000,00 entre 3 → 3.333,34 + 3.333,33 + 3.333,33", () => {
    expect(allocate(1000000, [1, 1, 1])).toEqual([333334, 333333, 333333]);
  });

  it("splits proportionally with the largest remainder", () => {
    // 1522 over 1250/3399/999/4501: floors 187/509/149/674 (sum 1519), remainders
    // .457/.733/.816/.995 → the 3 missing cents go to items 4, 3 and 2.
    expect(allocate(1522, [1250, 3399, 999, 4501])).toEqual([187, 510, 150, 675]);
  });

  it("breaks remainder ties by item order", () => {
    expect(allocate(2, [1, 1, 1])).toEqual([1, 1, 0]);
    expect(allocate(1, [5, 5])).toEqual([1, 0]);
  });

  it("gives nothing to a zero weight and splits zero into zeros", () => {
    expect(allocate(100, [0, 1, 1])).toEqual([0, 50, 50]);
    expect(allocate(0, [3, 7])).toEqual([0, 0]);
    expect(allocate(0, [0, 0])).toEqual([0, 0]);
  });

  it("stays exact with amounts past the safe-integer product", () => {
    const parts = allocate(9_999_999_999, [3_333_333_333, 3_333_333_333, 3_333_333_334]);
    expect(parts).toEqual([3_333_333_333, 3_333_333_333, 3_333_333_333]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(9_999_999_999);
  });

  it("rejects invalid input", () => {
    expect(codigo(() => allocate(100, []))).toBe("INVALID_INPUT");
    expect(codigo(() => allocate(-1, [1]))).toBe("INVALID_INPUT");
    expect(codigo(() => allocate(1.5, [1]))).toBe("INVALID_INPUT");
    expect(codigo(() => allocate(100, [1, -1]))).toBe("INVALID_INPUT");
    expect(codigo(() => allocate(100, [1, 0.5]))).toBe("INVALID_INPUT");
    expect(codigo(() => allocate(100, [0, 0]))).toBe("INVALID_INPUT");
  });
});

describe("montoDescuento", () => {
  it("rounds a percentage to the nearest cent and caps nothing by itself", () => {
    expect(montoDescuento(10149, { tipo: "porcentaje", valor: 15 })).toBe(1522);
    expect(montoDescuento(10010, { tipo: "porcentaje", valor: 15 })).toBe(1502); // 1501,5 → 1502
    expect(montoDescuento(5000, { tipo: "monto", valor: 700 })).toBe(700);
  });

  it("rejects invalid discounts", () => {
    expect(codigo(() => montoDescuento(100, { tipo: "porcentaje", valor: 101 }))).toBe("INVALID_INPUT");
    expect(codigo(() => montoDescuento(100, { tipo: "porcentaje", valor: -1 }))).toBe("INVALID_INPUT");
    expect(codigo(() => montoDescuento(100, { tipo: "monto", valor: 1.5 }))).toBe("INVALID_INPUT");
    expect(codigo(() => montoDescuento(100, { tipo: "monto", valor: -1 }))).toBe("INVALID_INPUT");
  });
});

describe("repartirDescuento (S21: descuento del 15 % sobre 4 ítems)", () => {
  it("splits exactly the 15 % among the 4 items", () => {
    const subtotales = [1250, 3399, 999, 4501];
    const reparto = repartirDescuento({ tipo: "porcentaje", valor: 15 }, subtotales);
    expect(reparto).toEqual([187, 510, 150, 675]);
    expect(reparto.reduce((a, b) => a + b, 0)).toBe(1522);
  });

  it("never splits more than the items are worth", () => {
    expect(repartirDescuento({ tipo: "monto", valor: 999999 }, [300, 700])).toEqual([300, 700]);
  });
});

describe("calcularTotales (S8, S11, S20)", () => {
  const items = [
    { subtotal: 1250, anulado: false },
    { subtotal: 3399, anulado: false },
    { subtotal: 5000, anulado: true },
    { subtotal: 999, anulado: false },
    { subtotal: 4501, anulado: false },
  ];

  it("adds non-voided items and subtracts discounts", () => {
    expect(
      calcularTotales({ items, descuentos: [{ tipo: "porcentaje", valor: 15 }], cobrado: 0, devuelto: 0 }),
    ).toEqual({ consumo: 10149, descuentos: 1522, total: 8627, cobrado: 0, devuelto: 0, saldo: 8627 });
  });

  it("never goes negative", () => {
    const t = calcularTotales({
      items: [{ subtotal: 1000, anulado: false }],
      descuentos: [{ tipo: "monto", valor: 800 }, { tipo: "porcentaje", valor: 50 }],
      cobrado: 0,
      devuelto: 0,
    });
    expect(t).toEqual({ consumo: 1000, descuentos: 1000, total: 0, cobrado: 0, devuelto: 0, saldo: 0 });
  });

  it("with no items or discounts everything is zero", () => {
    expect(calcularTotales({ items: [], descuentos: [], cobrado: 0, devuelto: 0 })).toEqual({
      consumo: 0,
      descuentos: 0,
      total: 0,
      cobrado: 0,
      devuelto: 0,
      saldo: 0,
    });
  });

  it("keeps the invariant consumo − descuentos = cobrado − devuelto + saldo", () => {
    const casos = [
      { cobrado: 0, devuelto: 0 },
      { cobrado: 5000, devuelto: 0 },
      { cobrado: 8627, devuelto: 0 },
      { cobrado: 8627, devuelto: 1250 },
    ];
    for (const { cobrado, devuelto } of casos) {
      const t = calcularTotales({ items, descuentos: [{ tipo: "porcentaje", valor: 15 }], cobrado, devuelto });
      expect(t.consumo - t.descuentos).toBe(t.cobrado - t.devuelto + t.saldo);
    }
    expect(
      calcularTotales({ items, descuentos: [], cobrado: 5000, devuelto: 0 }).saldo,
    ).toBe(5149);
  });
});

describe("descuentos-puntuales S5: repartirDescuentos (several discounts over some items)", () => {
  it("one discount over a subset splits exactly and leaves the others at 0", () => {
    const subtotales = [1001, 1002, 7997, 5000];
    const r = repartirDescuentos(subtotales, [{ descuento: { tipo: "porcentaje", valor: 15 }, items: [0, 1, 2] }]);
    expect(r).toEqual([150, 150, 1200, 0]);
    expect(r.reduce((a, b) => a + b, 0)).toBe(1500);
  });

  it("a single discount matches repartirDescuento", () => {
    const subtotales = [3333, 3333, 3334];
    const d = { tipo: "porcentaje", valor: 15 } as const;
    expect(repartirDescuentos(subtotales, [{ descuento: d, items: [0, 1, 2] }])).toEqual(repartirDescuento(d, subtotales));
  });

  it("each discount is computed on the original subtotals and capped at what is left (never negative)", () => {
    const r = repartirDescuentos([1000, 500], [
      { descuento: { tipo: "monto", valor: 900 }, items: [0, 1] },
      { descuento: { tipo: "porcentaje", valor: 50 }, items: [0, 1] },
    ]);
    expect(r).toEqual([1000, 500]);
  });

  it("a discount over no item or over items with nothing left adds 0", () => {
    expect(repartirDescuentos([0, 0], [{ descuento: { tipo: "monto", valor: 5 }, items: [0, 1] }])).toEqual([0, 0]);
    expect(repartirDescuentos([100], [{ descuento: { tipo: "monto", valor: 5 }, items: [] }])).toEqual([0]);
    expect(repartirDescuentos([100], [])).toEqual([0]);
  });
});
