import { describe, expect, it } from "vitest";
import type { Cuenta } from "@/convex/_lib/cuenta";
import { puedeCobrar, vistaCuenta } from "./cuenta";

const base: Cuenta = { items: [], consumo: 0, descuentos: 0, pagado: 0, enProceso: 0, saldo: 0 };
const item = (o: object = {}) => ({ anulado: false as const, nombre: "Locro", opciones: [], cantidad: 1, precioUnitario: 100, subtotal: 100, descuento: 0, pagado: false, ...o });

describe("vistaCuenta", () => {
  it("sin ítems es una cuenta vacía", () => {
    expect(vistaCuenta(base).vacia).toBe(true);
    expect(vistaCuenta({ ...base, items: [item()] }).vacia).toBe(false);
  });
  it("descuentos y en proceso solo aparecen si son mayores a 0", () => {
    const v = vistaCuenta({ ...base, items: [item()] });
    expect(v.mostrarDescuentos).toBe(false);
    expect(v.mostrarEnProceso).toBe(false);
    const w = vistaCuenta({ ...base, items: [item()], descuentos: 10, enProceso: 5 });
    expect(w.mostrarDescuentos).toBe(true);
    expect(w.mostrarEnProceso).toBe(true);
  });
  it("un saldo negativo es a favor, por su valor absoluto", () => {
    expect(vistaCuenta({ ...base, saldo: -300 })).toMatchObject({ aFavor: true, saldoMostrado: 300 });
    expect(vistaCuenta({ ...base, saldo: 300 })).toMatchObject({ aFavor: false, saldoMostrado: 300 });
    expect(vistaCuenta({ ...base, saldo: 0 })).toMatchObject({ aFavor: false, saldoMostrado: 0 });
  });
});

describe("puedeCobrar", () => {
  const c = { ...base, saldo: 500 };
  it("solo con permiso, saldo > 0 y nada en proceso", () => {
    expect(puedeCobrar(c, ["payments.register"])).toBe(true);
    expect(puedeCobrar(c, ["orders.read"])).toBe(false);
    expect(puedeCobrar({ ...c, saldo: 0 }, ["payments.register"])).toBe(false);
    expect(puedeCobrar({ ...c, saldo: -1 }, ["payments.register"])).toBe(false);
    expect(puedeCobrar({ ...c, enProceso: 1 }, ["payments.register"])).toBe(false);
  });
  it("mientras la cuenta no cargó no se puede cobrar", () => {
    expect(puedeCobrar(undefined, ["payments.register"])).toBe(false);
    expect(puedeCobrar(null, ["payments.register"])).toBe(false);
  });
});
