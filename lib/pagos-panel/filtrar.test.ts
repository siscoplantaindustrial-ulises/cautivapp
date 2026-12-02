import { describe, expect, it } from "vitest";
import { filtrarPagos } from "./filtrar";

const pagos = [
  { id: "a", monto: 1200000, revision: null, pedido: { cliente: "María Pérez" } },
  { id: "b", monto: 850050, revision: "Pago duplicado", pedido: { cliente: "José Núñez" } },
  { id: "c", monto: 500000, revision: null, pedido: { cliente: "Pedido de mesa" } },
];
const ids = (l: { id: string }[]) => l.map((p) => p.id);

describe("filtrarPagos", () => {
  it("sin filtros devuelve todo, en el mismo orden", () => {
    expect(ids(filtrarPagos(pagos, "", false))).toEqual(["a", "b", "c"]);
    expect(ids(filtrarPagos(pagos, "   ", false))).toEqual(["a", "b", "c"]);
  });
  it("busca por nombre sin distinguir mayúsculas ni tildes", () => {
    expect(ids(filtrarPagos(pagos, "maria", false))).toEqual(["a"]);
    expect(ids(filtrarPagos(pagos, "NUNEZ", false))).toEqual(["b"]);
    expect(ids(filtrarPagos(pagos, "pérez", false))).toEqual(["a"]);
    expect(ids(filtrarPagos(pagos, "mesa", false))).toEqual(["c"]);
  });
  it("busca por monto: 12000, 12.000 y $12.000 encuentran $12.000", () => {
    for (const q of ["12000", "12.000", "$12.000", " $ 12.000 "]) expect(ids(filtrarPagos(pagos, q, false))).toEqual(["a"]);
  });
  it("monto con decimales", () => {
    expect(ids(filtrarPagos(pagos, "8500,50", false))).toEqual(["b"]);
    expect(ids(filtrarPagos(pagos, "8500.5", false))).toEqual(["b"]);
  });
  it("un monto que no existe no encuentra nada", () => {
    expect(filtrarPagos(pagos, "7777", false)).toEqual([]);
  });
  it("solo en revisión", () => {
    expect(ids(filtrarPagos(pagos, "", true))).toEqual(["b"]);
    expect(filtrarPagos(pagos, "maria", true)).toEqual([]);
    expect(ids(filtrarPagos(pagos, "8500,50", true))).toEqual(["b"]);
  });
});
