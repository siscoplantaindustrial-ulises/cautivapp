import { describe, expect, it } from "vitest";
import {
  alternarItem,
  armarCobro,
  armarCobroDetalle,
  fijarFraccion,
  fraccionesLibres,
  itemElegible,
  itemIdsDeConflicto,
  personaVigente,
  quitarTomados,
  seleccionAArgs,
} from "./cobro-mesa";

const libre = (numerador: number, denominador: number) => ({ numerador, denominador });
const it1 = { itemId: "i1", pagado: false, enProceso: false, subtotal: 900, descuento: 0, libre: libre(1, 1) };

describe("S5: ítems y fracciones que se pueden elegir", () => {
  it("un ítem libre se elige entero o en 1/2 a 1/10", () => {
    expect(fraccionesLibres(libre(1, 1))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
  it("con parte tomada solo entran las fracciones que caben en lo libre", () => {
    expect(fraccionesLibres(libre(1, 2))).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(fraccionesLibres(libre(2, 3))).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(fraccionesLibres(libre(1, 3))).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
    expect(fraccionesLibres(libre(0, 1))).toEqual([]);
  });
  it("no se elige lo pagado, lo bonificado, lo reservado del todo ni lo sin id; sin libre, lo en proceso tampoco", () => {
    expect(itemElegible(it1)).toBe(true);
    expect(itemElegible({ ...it1, pagado: true })).toBe(false);
    expect(itemElegible({ ...it1, descuento: 900 })).toBe(false);
    expect(itemElegible({ ...it1, enProceso: true, libre: libre(0, 1) })).toBe(false);
    expect(itemElegible({ ...it1, enProceso: true, libre: libre(1, 2) })).toBe(true);
    expect(itemElegible({ ...it1, libre: undefined, enProceso: true })).toBe(false);
    expect(itemElegible({ ...it1, itemId: undefined })).toBe(false);
  });
});

describe("S5 S6: la selección", () => {
  it("tocar un ítem lo suma entero (o con la mayor fracción libre) y tocarlo de nuevo lo saca", () => {
    let s = alternarItem({}, it1);
    expect(s).toEqual({ i1: 1 });
    s = alternarItem(s, it1);
    expect(s).toEqual({});
    expect(alternarItem({}, { ...it1, libre: libre(1, 2) })).toEqual({ i1: 2 });
  });
  it("cambia la fracción de un ítem elegido sin tocar los otros; nunca más de 10", () => {
    expect(fijarFraccion({ i1: 1, i2: 1 }, "i1", 4)).toEqual({ i1: 4, i2: 1 });
    expect(fijarFraccion({ i1: 1 }, "i1", 11)).toEqual({ i1: 1 });
    expect(fijarFraccion({ i1: 1 }, "i9", 2)).toEqual({ i1: 1 });
  });
  it("arma los argumentos del servidor en el orden elegido", () => {
    expect(seleccionAArgs({ i2: 1, i1: 4 })).toEqual([
      { itemId: "i2", numerador: 1, denominador: 1 },
      { itemId: "i1", numerador: 1, denominador: 4 },
    ]);
  });
  it("§9: quita de la selección los ítems tomados por otro y dice cuáles eran", () => {
    expect(quitarTomados({ i1: 1, i2: 2, i3: 1 }, ["i2", "ix"])).toEqual({ seleccion: { i1: 1, i3: 1 }, quitados: ["i2"] });
    expect(quitarTomados({ i1: 1 }, [])).toEqual({ seleccion: { i1: 1 }, quitados: [] });
  });
  it("lee los itemIds de un CONFLICT del servidor", () => {
    expect(itemIdsDeConflicto({ data: { code: "CONFLICT", message: "m", itemIds: ["a", "b"] } })).toEqual(["a", "b"]);
    expect(itemIdsDeConflicto({ data: { code: "CONFLICT", message: "m" } })).toEqual([]);
    expect(itemIdsDeConflicto(new Error("x"))).toEqual([]);
    expect(itemIdsDeConflicto(null)).toEqual([]);
  });
});

describe("S5: la persona elegida sigue debiendo", () => {
  const personas = [{ id: "a", falta: 500 }, { id: "b", falta: 0 }];
  it("una persona que todavía debe sigue vigente", () => {
    expect(personaVigente("a", personas)).toBe("a");
  });
  it("una que ya pagó todo, una que no existe o ninguna se descartan", () => {
    expect(personaVigente("b", personas)).toBeNull();
    expect(personaVigente("z", personas)).toBeNull();
    expect(personaVigente(null, personas)).toBeNull();
    expect(personaVigente("a", undefined)).toBeNull();
  });
});

describe("S5 S9: armar el cobro por persona o por ítems con el monto del servidor", () => {
  const prop = { tipo: "pct", pct: 10 } as const;
  it("por persona: pide elegir a alguien y esperar la cotización", () => {
    expect(armarCobroDetalle({ forma: "persona", personaId: null, seleccion: {}, propina: prop, monto: null })).toEqual({ ok: false, motivo: "sin_persona" });
    expect(armarCobroDetalle({ forma: "persona", personaId: "a", seleccion: {}, propina: prop, monto: null })).toEqual({ ok: false, motivo: "sin_cotizacion" });
  });
  it("por persona: manda personaId y la propina sale del monto cotizado, aparte", () => {
    expect(armarCobroDetalle({ forma: "persona", personaId: "a", seleccion: {}, propina: prop, monto: 55000 })).toEqual({
      ok: true,
      args: { forma: "persona", personaId: "a", propina: 5500 },
      monto: 55000,
    });
  });
  it("por ítems: al menos un ítem; manda la selección", () => {
    expect(armarCobroDetalle({ forma: "items", personaId: null, seleccion: {}, propina: prop, monto: null })).toEqual({ ok: false, motivo: "sin_items" });
    expect(armarCobroDetalle({ forma: "items", personaId: null, seleccion: { i1: 2 }, propina: { tipo: "pct", pct: 0 }, monto: 45000 })).toEqual({
      ok: true,
      args: { forma: "items", seleccion: [{ itemId: "i1", numerador: 1, denominador: 2 }], propina: 0 },
      monto: 45000,
    });
  });
  it("una cotización sin monto o una propina inválida no se puede cobrar", () => {
    expect(armarCobroDetalle({ forma: "items", personaId: null, seleccion: { i1: 1 }, propina: prop, monto: 0 })).toEqual({ ok: false, motivo: "sin_cotizacion" });
    expect(armarCobroDetalle({ forma: "items", personaId: null, seleccion: { i1: 1 }, propina: { tipo: "libre", texto: "abc" }, monto: 100 })).toEqual({
      ok: false,
      motivo: "propina_invalida",
    });
  });
  it("PRESERVE: todo arma igual que antes", () => {
    expect(armarCobro({ forma: "todo", textoMonto: "", propina: { tipo: "pct", pct: 0 }, disponible: 10000, division: null })).toEqual({
      ok: true,
      args: { forma: "todo", propina: 0 },
      monto: 10000,
    });
  });
});
