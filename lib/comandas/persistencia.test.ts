import { describe, expect, it } from "vitest";
import { COMANDA_VACIA, type Comanda } from "./comanda";
import { claveAlmacen, leerComanda, serializarComanda } from "./persistencia";

const item = { id: "a1", productId: "p1", nombre: "Milanesa", opciones: ["o1"], variantes: ["Papas"], cantidad: 2, notas: "sin sal" };

describe("persistencia de la comanda", () => {
  it("la clave del almacenamiento es por sesión", () => {
    expect(claveAlmacen("s123")).toBe("comanda:s123");
  });

  it("guarda y lee los ítems y la clave de envío sin confirmar", () => {
    const c: Comanda = { items: [item], clave: "abcdef0123456789" };
    expect(leerComanda(serializarComanda(c))).toEqual(c);
  });

  it("una comanda guardada antes de la libre (sin libres ni porLaLibre) se lee con sus ítems intactos", () => {
    const raw = JSON.stringify({ items: [item], clave: null });
    expect(leerComanda(raw)).toEqual({ items: [item], clave: null });
    expect(leerComanda(raw).items[0]).not.toHaveProperty("porLaLibre");
  });

  it("sin dato, con basura o con forma inválida vuelve a la comanda vacía", () => {
    expect(leerComanda(null)).toEqual(COMANDA_VACIA);
    expect(leerComanda("{no json")).toEqual(COMANDA_VACIA);
    expect(leerComanda('{"items":[{"id":1}],"clave":null}')).toEqual(COMANDA_VACIA);
    expect(leerComanda('{"items":[],"clave":5}')).toEqual(COMANDA_VACIA);
  });
});
