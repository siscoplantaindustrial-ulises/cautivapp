import { describe, expect, it } from "vitest";
import { agregarItem, cargaDelEnvio, COMANDA_VACIA, elegirNombreNuevo, unirPersonas } from "./comanda";
import { leerComanda, serializarComanda } from "./persistencia";

const flan = { productId: "p2", nombre: "Flan", opciones: [], variantes: [], cantidad: 1, notas: "" };
const ana = { id: "per1", nombre: "Ana" };

describe("S2: a nombre de", () => {
  it("each item keeps the person chosen when it was added; no person is 'de la mesa'", () => {
    let c = agregarItem(COMANDA_VACIA, { ...flan, persona: ana });
    c = agregarItem(c, { ...flan, productId: "p3", persona: { nombre: "Beto" } });
    c = agregarItem(c, { ...flan, productId: "p4" });
    expect(cargaDelEnvio(c)).toEqual([
      { productId: "p2", opciones: [], cantidad: 1, persona: { id: "per1" } },
      { productId: "p3", opciones: [], cantidad: 1, persona: { nombre: "Beto" } },
      { productId: "p4", opciones: [], cantidad: 1 },
    ]);
  });

  it("the same product for different people stays in separate lines; for the same person it adds up", () => {
    let c = agregarItem(COMANDA_VACIA, { ...flan, persona: ana });
    c = agregarItem(c, { ...flan, persona: { nombre: "Beto" } });
    c = agregarItem(c, { ...flan, persona: ana });
    c = agregarItem(c, flan);
    expect(c.items.map((i) => [i.persona?.nombre ?? null, i.cantidad])).toEqual([["Ana", 2], ["Beto", 1], [null, 1]]);
  });

  it("the person survives a reload; a malformed person reads as an empty comanda", () => {
    const c = agregarItem(COMANDA_VACIA, { ...flan, persona: ana });
    expect(leerComanda(serializarComanda(c))).toEqual(c);
    const roto = JSON.stringify({ items: [{ ...c.items[0], persona: { id: 3 } }], clave: null });
    expect(leerComanda(roto)).toEqual(COMANDA_VACIA);
  });
});

describe("S2: '+ nombre' y la lista de nombres", () => {
  it("trims the name, rejects empty and longer than 30", () => {
    expect(elegirNombreNuevo("  Lauti ", [])).toEqual({ ok: true, persona: { nombre: "Lauti" } });
    expect(elegirNombreNuevo("   ", [])).toEqual({ ok: false, motivo: "vacio" });
    expect(elegirNombreNuevo("x".repeat(31), [])).toEqual({ ok: false, motivo: "largo" });
    expect(elegirNombreNuevo("x".repeat(30), []).ok).toBe(true);
  });

  it("a name that already exists (ignoring case) picks that person instead of making another", () => {
    expect(elegirNombreNuevo("ana", [ana])).toEqual({ ok: true, persona: ana });
    expect(elegirNombreNuevo(" ANA ", [{ nombre: "Ana" }])).toEqual({ ok: true, persona: { nombre: "Ana" } });
  });

  it("the chips are the session's people followed by the new names not yet sent", () => {
    expect(unirPersonas([ana], [{ nombre: "Beto" }, { nombre: "ana" }, { nombre: "Beto" }])).toEqual([ana, { nombre: "Beto" }]);
    expect(unirPersonas([], [])).toEqual([]);
  });
});
