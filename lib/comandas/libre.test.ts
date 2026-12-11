import { describe, expect, it } from "vitest";
import { COMANDA_VACIA, agregarItem, cargaDelEnvio, cambiarCantidad, iniciarEnvio, type Comanda } from "./comanda";
import {
  agregarLibre,
  alternarPorLaLibre,
  cambiarCantidadLibre,
  libresDelEnvio,
  puedeIrPorLaLibre,
  puedeAlternarPorLaLibre,
  quitarLibre,
  type LibreActiva,
} from "./libre";
import { claveAlmacen, leerComanda, serializarComanda } from "./persistencia";

const pizza: LibreActiva = { promoId: "l1", nombre: "Pizza libre", valor: 2500000, alcance: "producto", productIds: ["p1"] };
const porCategoria: LibreActiva = { promoId: "l2", nombre: "Empanadas libres", valor: 1000000, alcance: "categoria", categoryIds: ["c9"] };
const mila = { productId: "p1", nombre: "Pizza muzza", opciones: [], variantes: [], cantidad: 1, notas: "" };
const flan = { productId: "p2", nombre: "Flan", opciones: [], variantes: [], cantidad: 1, notas: "" };
const libre = { promoId: "l1", nombre: "Pizza libre", precio: 2500000, cantidad: 3 };

describe("S4 L3a: cargar la libre en la comanda (cantidad = personas)", () => {
  it("agrega la libre con su cantidad y la misma promo y persona suma cantidad", () => {
    const c = agregarLibre(agregarLibre(COMANDA_VACIA, libre), { ...libre, cantidad: 2 });
    expect(c.libres).toHaveLength(1);
    expect(c.libres?.[0]).toMatchObject({ promoId: "l1", cantidad: 5 });
  });

  it("la libre de otra persona es otra línea (se asigna como cualquier ítem)", () => {
    const c = agregarLibre(agregarLibre(COMANDA_VACIA, { ...libre, persona: { nombre: "Ana" } }), { ...libre, persona: { nombre: "Beto" } });
    expect(c.libres).toHaveLength(2);
  });

  it("la cantidad se mantiene entre 1 y 99 y quitar la saca", () => {
    let c = agregarLibre(COMANDA_VACIA, libre);
    const id = c.libres![0].id;
    c = cambiarCantidadLibre(c, id, -10);
    expect(c.libres![0].cantidad).toBe(1);
    c = cambiarCantidadLibre(c, id, 500);
    expect(c.libres![0].cantidad).toBe(99);
    expect(quitarLibre(c, id, true).libres).toEqual([]);
  });

  it("con el envío en curso (clave) la comanda no cambia", () => {
    const c = iniciarEnvio(agregarLibre(COMANDA_VACIA, libre), () => "k".repeat(16));
    expect(agregarLibre(c, libre)).toBe(c);
    expect(cambiarCantidadLibre(c, c.libres![0].id, 1)).toBe(c);
    expect(quitarLibre(c, c.libres![0].id, true)).toBe(c);
    expect(alternarPorLaLibre(agregarItem(COMANDA_VACIA, mila), "x")).toBeDefined();
  });

  it("el envío lleva libres [{promoId, cantidad, persona?}]", () => {
    const c = agregarLibre(agregarLibre(COMANDA_VACIA, libre), { ...libre, promoId: "l2", cantidad: 1, persona: { id: "s1", nombre: "Ana" } });
    expect(libresDelEnvio(c)).toEqual([
      { promoId: "l1", cantidad: 3 },
      { promoId: "l2", cantidad: 1, persona: { id: "s1" } },
    ]);
    expect(libresDelEnvio(COMANDA_VACIA)).toEqual([]);
  });
});

describe("S2 L2: «Va por la libre» arranca apagado y solo se ofrece donde corresponde", () => {
  it("un ítem recién agregado no va por la libre y el envío no lleva porLaLibre", () => {
    const c = agregarItem(COMANDA_VACIA, mila);
    expect(c.items[0].porLaLibre).toBeUndefined();
    expect(cargaDelEnvio(c)).toEqual([{ productId: "p1", opciones: [], cantidad: 1 }]);
  });

  it("se ofrece solo en un producto elegible y con una libre en la mesa o en la comanda", () => {
    expect(puedeIrPorLaLibre([pizza], "p1", "c1", true)).toBe(true);
    expect(puedeIrPorLaLibre([pizza], "p2", "c1", true)).toBe(false); // no elegible
    expect(puedeIrPorLaLibre([pizza], "p1", "c1", false)).toBe(false); // la mesa no tiene la libre
    expect(puedeIrPorLaLibre([], "p1", "c1", true)).toBe(false); // ninguna libre activa
    expect(puedeIrPorLaLibre([porCategoria], "p7", "c9", true)).toBe(true); // por categoría
    expect(puedeIrPorLaLibre([porCategoria], "p7", "c1", true)).toBe(false);
  });

  it("alternar lo prende y lo apaga, y el envío lleva porLaLibre: true solo en ese ítem", () => {
    let c = agregarItem(agregarItem(COMANDA_VACIA, mila), flan);
    c = alternarPorLaLibre(c, c.items[0].id);
    expect(c.items.map((i) => i.porLaLibre === true)).toEqual([true, false]);
    expect(cargaDelEnvio(c)).toEqual([
      { productId: "p1", opciones: [], cantidad: 1, porLaLibre: true },
      { productId: "p2", opciones: [], cantidad: 1 },
    ]);
    c = alternarPorLaLibre(c, c.items[0].id);
    expect(c.items[0].porLaLibre).toBeUndefined();
    expect(cargaDelEnvio(c)[0]).not.toHaveProperty("porLaLibre");
  });

  it("el mismo producto con y sin la libre son líneas distintas; con la misma marca suman cantidad", () => {
    let c = agregarItem(COMANDA_VACIA, mila);
    c = alternarPorLaLibre(c, c.items[0].id);
    c = agregarItem(c, mila);
    expect(c.items).toHaveLength(2);
    c = agregarItem(c, { ...mila, porLaLibre: true });
    expect(c.items).toHaveLength(2);
    expect(c.items[0].cantidad).toBe(2);
    expect(cambiarCantidad(c, c.items[0].id, 1).items[0].cantidad).toBe(3);
  });

  it("quitar la última libre (de la comanda y de la mesa) apaga la marca de todos los ítems", () => {
    let c = agregarLibre(agregarItem(COMANDA_VACIA, mila), libre);
    c = alternarPorLaLibre(c, c.items[0].id);
    expect(quitarLibre(c, c.libres![0].id, true).items[0].porLaLibre).toBe(true); // la mesa aún tiene libre
    expect(quitarLibre(c, c.libres![0].id, false).items[0].porLaLibre).toBeUndefined();
  });

  it("alternar con el envío en curso no cambia nada", () => {
    const c = iniciarEnvio(agregarItem(COMANDA_VACIA, mila), () => "k".repeat(16));
    expect(alternarPorLaLibre(c, c.items[0].id)).toBe(c);
  });
});

describe("S2: una marca puesta por el mozo siempre se puede sacar", () => {
  it("con la libre en la mesa se puede marcar y desmarcar; al desaparecer la libre solo se puede desmarcar", () => {
    let c = agregarItem(COMANDA_VACIA, mila);
    const id = c.items[0].id;
    expect(puedeAlternarPorLaLibre(c.items[0], [pizza], "p1", "c1", true)).toBe(true); // se puede marcar
    c = alternarPorLaLibre(c, id);
    expect(c.items[0].porLaLibre).toBe(true);
    // la libre desaparece (anulada, fuera de horario o comanda recargada): la marca no se borra sola
    expect(puedeAlternarPorLaLibre(c.items[0], [], "p1", "c1", false)).toBe(true); // se puede desmarcar
    expect(puedeAlternarPorLaLibre(c.items[0], [pizza], "p1", "c1", false)).toBe(true);
    c = alternarPorLaLibre(c, id);
    expect(c.items[0].porLaLibre).toBeUndefined();
    expect(puedeAlternarPorLaLibre(c.items[0], [], "p1", "c1", false)).toBe(false); // y no se puede marcar de nuevo
    expect(puedeAlternarPorLaLibre(c.items[0], [pizza], "p1", "c1", false)).toBe(false);
    expect(puedeAlternarPorLaLibre(c.items[0], [pizza], "p2", "c1", true)).toBe(false); // no elegible
  });
});

describe("persistencia de la libre en la comanda", () => {
  it("guarda y lee las libres y la marca porLaLibre", () => {
    let c: Comanda = agregarLibre(agregarItem(COMANDA_VACIA, mila), { ...libre, persona: { id: "s1", nombre: "Ana" } });
    c = alternarPorLaLibre(c, c.items[0].id);
    expect(leerComanda(serializarComanda(c))).toEqual(c);
    expect(claveAlmacen("s")).toBe("comanda:s");
  });

  it("una libre malformada lee como comanda vacía; una comanda vieja sin libres sigue igual", () => {
    expect(leerComanda('{"items":[],"clave":null,"libres":[{"id":1}]}')).toEqual(COMANDA_VACIA);
    expect(leerComanda('{"items":[],"clave":null,"libres":5}')).toEqual(COMANDA_VACIA);
    expect(leerComanda('{"items":[],"clave":null}')).toEqual(COMANDA_VACIA);
  });
});
