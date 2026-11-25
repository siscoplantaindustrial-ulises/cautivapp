import { describe, expect, it } from "vitest";
import {
  COMANDA_VACIA,
  agregarItem,
  cambiarCantidad,
  cambiarNotas,
  cargaDelEnvio,
  envioConfirmado,
  envioRechazado,
  esRechazoDelServidor,
  iniciarEnvio,
  nuevaClave,
  ordenarItems,
  quitarItem,
  seleccionCompleta,
  type Comanda,
} from "./comanda";

const mila = { productId: "p1", nombre: "Milanesa", opciones: ["o1"], variantes: ["Jugosa"], cantidad: 1, notas: "" };
const flan = { productId: "p2", nombre: "Flan", opciones: [], variantes: [], cantidad: 2, notas: "  sin crema " };
let n = 0;
const generar = () => `clave-${String(++n).padStart(12, "0")}`;

function cargada(): Comanda {
  return agregarItem(agregarItem(COMANDA_VACIA, mila), flan);
}

describe("S3 RF1: cargar varios ítems y enviarlos juntos", () => {
  it("adds items with their own ids and builds the send payload with trimmed notes", () => {
    const c = cargada();
    expect(c.items.map((i) => i.nombre)).toEqual(["Milanesa", "Flan"]);
    expect(new Set(c.items.map((i) => i.id)).size).toBe(2);
    expect(cargaDelEnvio(c)).toEqual([
      { productId: "p1", opciones: ["o1"], cantidad: 1 },
      { productId: "p2", opciones: [], cantidad: 2, notas: "sin crema" },
    ]);
  });

  it("the same product without variants added twice adds up its quantity", () => {
    const c = agregarItem(agregarItem(COMANDA_VACIA, { ...flan, notas: "" }), { ...flan, notas: "", cantidad: 1 });
    expect(c.items.map((i) => [i.nombre, i.cantidad])).toEqual([["Flan", 3]]);
  });

  it("changes quantity between 1 and 99, edits notes and removes items", () => {
    let c = cargada();
    const [a, b] = c.items;
    c = cambiarCantidad(c, a.id, -1);
    expect(c.items[0].cantidad).toBe(1);
    c = cambiarCantidad(c, a.id, +1);
    expect(c.items[0].cantidad).toBe(2);
    c = cambiarCantidad({ ...c, items: c.items.map((i) => ({ ...i, cantidad: 99 })) }, a.id, +1);
    expect(c.items[0].cantidad).toBe(99);
    c = cambiarNotas(c, b.id, "con dulce");
    expect(c.items[1].notas).toBe("con dulce");
    c = quitarItem(c, a.id);
    expect(c.items.map((i) => i.nombre)).toEqual(["Flan"]);
  });
});

describe("S8 S11: el envío no se da por hecho y se reintenta con la misma clave", () => {
  it("a send takes a key and keeps it on every retry until it is confirmed", () => {
    const c1 = iniciarEnvio(cargada(), generar);
    expect(c1.clave).toMatch(/^clave-/);
    const c2 = iniciarEnvio(c1, generar);
    expect(c2.clave).toBe(c1.clave);
    expect(envioConfirmado()).toEqual(COMANDA_VACIA);
  });

  it("while a send is unconfirmed the items cannot change, so a retry sends the same thing", () => {
    const c = iniciarEnvio(cargada(), generar);
    const [a] = c.items;
    expect(agregarItem(c, mila)).toBe(c);
    expect(quitarItem(c, a.id)).toBe(c);
    expect(cambiarCantidad(c, a.id, 1)).toBe(c);
    expect(cambiarNotas(c, a.id, "x")).toBe(c);
  });

  it("a server rejection was not stored: it unlocks the comanda and keeps the items", () => {
    const c = envioRechazado(iniciarEnvio(cargada(), generar));
    expect(c.clave).toBeNull();
    expect(c.items).toHaveLength(2);
  });

  it("tells a server rejection (ConvexError data) from a lost connection", () => {
    expect(esRechazoDelServidor({ data: { code: "CONFLICT", message: "La mesa no está abierta." } })).toBe(true);
    expect(esRechazoDelServidor(new Error("Connection lost while action was in flight"))).toBe(false);
    expect(esRechazoDelServidor(undefined)).toBe(false);
  });

  it("generates keys the server accepts, different each time", () => {
    const a = nuevaClave();
    expect(a).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    expect(nuevaClave()).not.toBe(a);
  });
});

describe("S4: ítems de la mesa por estado", () => {
  const item = (nombre: string, estado: string, anulado = false) => ({ nombre, estado, anulado });
  it("ready first, then in preparation, pending, delivered, and voided last, keeping send order", () => {
    const orden = ordenarItems([
      item("a", "entregado"),
      item("b", "pendiente"),
      item("c", "listo", true),
      item("d", "listo"),
      item("e", "en_preparacion"),
      item("f", "pendiente"),
    ]);
    expect(orden.map((i) => i.nombre)).toEqual(["d", "e", "b", "f", "a", "c"]);
  });
});

describe("S3: elegir variantes", () => {
  const grupos = [
    { _id: "g1", obligatorio: true, minimo: 1, maximo: 1, opciones: [{ _id: "x" }, { _id: "y" }] },
    { _id: "g2", obligatorio: false, minimo: 0, maximo: 2, opciones: [{ _id: "z" }] },
  ];
  it("is complete only when every group is within its limits", () => {
    expect(seleccionCompleta(grupos, {})).toBe(false);
    expect(seleccionCompleta(grupos, { g1: ["x"] })).toBe(true);
    expect(seleccionCompleta(grupos, { g1: ["x"], g2: ["z"] })).toBe(true);
    expect(seleccionCompleta(grupos, { g1: ["x", "y"] })).toBe(false);
    expect(seleccionCompleta([{ ...grupos[1], obligatorio: true }], {})).toBe(false);
  });
});
