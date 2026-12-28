import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import type { Cuenta } from "@/convex/_lib/cuenta";
import { detalleDeForma, faltaElegir, formasParaElegir, nombresDeItems, personaInicial, personasQueDeben, quitarTomadosDeError, resolverPersona } from "./por-items";

const item = (itemId: string, nombre: string, o: object = {}) => ({ anulado: false as const, nombre, opciones: [], cantidad: 1, precioUnitario: 100, subtotal: 100, descuento: 0, pagado: false, itemId, ...o });
const cuenta = {
  items: [item("i1", "Pizza"), item("i2", "Cerveza"), { anulado: true as const, nombre: "Flan", opciones: [], cantidad: 1 }],
  consumo: 200,
  descuentos: 0,
  pagado: 0,
  enProceso: 0,
  saldo: 200,
  porPersona: {
    personas: [
      { id: "p1", nombre: "Ana", subtotal: 100, falta: 100, items: [] },
      { id: "p2", nombre: "Beto", subtotal: 100, falta: 0, items: [] },
      { id: "p3", nombre: "Cata", subtotal: 0, falta: 0, items: [] },
    ],
    sinAsignar: [],
  },
} as unknown as Cuenta;

describe("S5: qué se manda para cotizar y pagar", () => {
  it("persona → {forma, personaId}; items → {forma, seleccion} con numerador 1", () => {
    expect(detalleDeForma("persona", { personaId: "p1", seleccion: {} })).toEqual({ forma: "persona", personaId: "p1" });
    expect(detalleDeForma("items", { personaId: null, seleccion: { i1: 1, i2: 4 } })).toEqual({
      forma: "items",
      seleccion: [
        { itemId: "i1", numerador: 1, denominador: 1 },
        { itemId: "i2", numerador: 1, denominador: 4 },
      ],
    });
  });
  it("las formas de siempre mandan solo su forma (sin datos de persona ni ítems)", () => {
    expect(detalleDeForma("todo", { personaId: "p1", seleccion: { i1: 1 } })).toEqual({ forma: "todo" });
    expect(detalleDeForma("partes", { personaId: null, seleccion: {} })).toEqual({ forma: "partes" });
    expect(detalleDeForma("monto", { personaId: null, seleccion: {} })).toEqual({ forma: "monto" });
  });
  it("falta elegir persona o ítems antes de cotizar", () => {
    expect(faltaElegir("persona", { personaId: null, seleccion: {} })).toBe(true);
    expect(faltaElegir("persona", { personaId: "p1", seleccion: {} })).toBe(false);
    expect(faltaElegir("items", { personaId: null, seleccion: {} })).toBe(true);
    expect(faltaElegir("items", { personaId: null, seleccion: { i1: 1 } })).toBe(false);
    expect(faltaElegir("todo", { personaId: null, seleccion: {} })).toBe(false);
  });
});

describe("S5: «Pago lo de María»", () => {
  it("ofrece solo a quien todavía debe algo", () => {
    expect(personasQueDeben(cuenta)).toEqual([{ id: "p1", nombre: "Ana", falta: 100 }]);
  });
  it("sin personas en la mesa no hay a quién ofrecer", () => {
    expect(personasQueDeben({ ...cuenta, porPersona: undefined })).toEqual([]);
  });
  it("«Soy …» preselecciona solo si esa persona todavía debe algo", () => {
    const deben = personasQueDeben(cuenta);
    expect(personaInicial("p1", deben)).toBe("p1");
    expect(personaInicial("p2", deben)).toBeNull();
    expect(personaInicial(null, deben)).toBeNull();
  });
});

describe("S6: alguien ya eligió esos ítems", () => {
  const conflicto = (ids: string[]) => new ConvexError({ code: "CONFLICT", message: "tomado", itemIds: ids });
  it("nombra los ítems por id, sin los anulados ni los desconocidos", () => {
    expect(nombresDeItems(cuenta, ["i2", "zzz", "i1"])).toEqual(["Cerveza", "Pizza"]);
  });
  it("saca de la selección los ítems del CONFLICT y dice cuáles", () => {
    const r = quitarTomadosDeError(conflicto(["i1"]), { i1: 1, i2: 2 }, cuenta);
    expect(r).toEqual({ seleccion: { i2: 2 }, quitados: ["i1"], nombres: ["Pizza"] });
  });
  it("un CONFLICT con ítems que no estaban elegidos no cambia nada pero avisa", () => {
    const r = quitarTomadosDeError(conflicto(["i9"]), { i2: 2 }, cuenta);
    expect(r).toEqual({ seleccion: { i2: 2 }, quitados: [], nombres: [] });
  });
  it("otro error (sin itemIds) no es un conflicto de ítems", () => {
    expect(quitarTomadosDeError(new ConvexError({ code: "CONFLICT", message: "x" }), { i1: 1 }, cuenta)).toBeNull();
    expect(quitarTomadosDeError(new Error("boom"), { i1: 1 }, cuenta)).toBeNull();
  });
});


describe("S5: la persona elegida terminó de pagar mientras se elegía", () => {
  it("si sigue debiendo no cambia nada", () => {
    expect(resolverPersona("p1", cuenta, null)).toEqual({ personaId: "p1", reiniciada: false, nombre: null });
  });
  it("sin persona elegida no hay nada que reiniciar", () => {
    expect(resolverPersona(null, cuenta, "p1")).toEqual({ personaId: null, reiniciada: false, nombre: null });
  });
  it("si ya pagó todo pasa a «Soy» si esa persona todavía debe, y dice quién era", () => {
    expect(resolverPersona("p2", cuenta, "p1")).toEqual({ personaId: "p1", reiniciada: true, nombre: "Beto" });
  });
  it("si «Soy» tampoco debe (o no hay) queda sin elegir", () => {
    expect(resolverPersona("p2", cuenta, "p3")).toEqual({ personaId: null, reiniciada: true, nombre: "Beto" });
    expect(resolverPersona("p2", cuenta, null)).toEqual({ personaId: null, reiniciada: true, nombre: "Beto" });
  });
});

describe("«¿Qué querés pagar?»: tres formas a la vista y el resto en «Más opciones»", () => {
  it("con nombres y partes: todo, persona y partes a la vista", () => {
    expect(formasParaElegir({ conNombres: true, conPartes: true })).toEqual({ aLaVista: ["todo", "persona", "partes"], mas: ["items", "monto"] });
  });
  it("sin nombres no ofrece «Lo de una persona»; sin división posible, tampoco «Partes iguales»", () => {
    expect(formasParaElegir({ conNombres: false, conPartes: true })).toEqual({ aLaVista: ["todo", "partes", "items"], mas: ["monto"] });
    expect(formasParaElegir({ conNombres: false, conPartes: false })).toEqual({ aLaVista: ["todo", "items", "monto"], mas: [] });
  });
});
