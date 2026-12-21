import { describe, expect, it } from "vitest";
import { agregarItem, COMANDA_VACIA, iniciarEnvio } from "./comanda";
import { repetirItems, ultimaRonda, type ItemRepetible } from "./repetir";

const item = (x: Partial<ItemRepetible> = {}): ItemRepetible => ({
  orderId: "o1", productId: "ipa", opciones: [], nombre: "IPA", variantes: [], cantidad: 1, notas: null, anulado: false, personaId: null, libre: null, ...x,
});
const todo = new Set(["ipa", "mila"]);

describe("ultimaRonda", () => {
  it("is the last send, without voided items or the libre charge", () => {
    const items = [item(), item({ orderId: "o2", nombre: "A" }), item({ orderId: "o2", anulado: true }), item({ orderId: "o2", productId: null, libre: { rol: "cobro" } })];
    expect(ultimaRonda(items).map((i) => i.nombre)).toEqual(["A"]);
  });
  it("skips a send voided completely", () => {
    expect(ultimaRonda([item(), item({ orderId: "o2", anulado: true })]).map((i) => i.orderId)).toEqual(["o1"]);
    expect(ultimaRonda([])).toEqual([]);
  });
});

describe("repetirItems", () => {
  it("keeps options, note, quantity, person and the libre mark", () => {
    const r = repetirItems(COMANDA_VACIA, [item({ productId: "mila", opciones: ["j"], variantes: ["Jugosa"], cantidad: 2, notas: "sin sal", personaId: "p1", libre: { rol: "porLaLibre" } })], todo, [{ id: "p1", nombre: "Ana" }]);
    expect(r.sinSumar).toEqual([]);
    expect(r.comanda.items).toEqual([expect.objectContaining({ productId: "mila", opciones: ["j"], variantes: ["Jugosa"], cantidad: 2, notas: "sin sal", persona: { id: "p1", nombre: "Ana" }, porLaLibre: true })]);
  });
  it("adds up with the same line already in the comanda", () => {
    const c = agregarItem(COMANDA_VACIA, { productId: "ipa", nombre: "IPA", opciones: [], variantes: [], cantidad: 1, notas: "" });
    expect(repetirItems(c, [item({ cantidad: 2 })], todo, []).comanda.items.map((i) => i.cantidad)).toEqual([3]);
  });
  it("leaves out and names what can not be loaded now", () => {
    const r = repetirItems(COMANDA_VACIA, [item(), item({ productId: "flan", nombre: "Flan" })], todo, []);
    expect(r.comanda.items.map((i) => i.nombre)).toEqual(["IPA"]);
    expect(r.sinSumar).toEqual(["Flan"]);
  });
  it("never changes a comanda whose send is unconfirmed", () => {
    const c = iniciarEnvio(agregarItem(COMANDA_VACIA, { productId: "mila", nombre: "Mila", opciones: [], variantes: [], cantidad: 1, notas: "" }));
    expect(repetirItems(c, [item()], todo, []).comanda).toEqual(c);
  });
});
