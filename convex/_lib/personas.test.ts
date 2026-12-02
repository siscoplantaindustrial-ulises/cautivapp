import { describe, expect, it } from "vitest";
import { nombreValido, repartoPorPersona, type ItemReparto } from "./personas";

const personas = (...nombres: string[]) => nombres.map((nombre, i) => ({ id: `p${i + 1}`, nombre }));
const item = (id: string, neto: number, personaIds: string[] = [], extra: Partial<ItemReparto> = {}): ItemReparto => ({
  itemId: id,
  nombre: id,
  opciones: [],
  cantidad: 1,
  neto,
  personaIds,
  pagado: false,
  ...extra,
});

describe("nombreValido (S2: trimmed, 1-30 chars)", () => {
  it("trims and accepts 1 and 30 chars", () => {
    expect(nombreValido("  Ana ")).toBe("Ana");
    expect(nombreValido("a")).toBe("a");
    expect(nombreValido("a".repeat(30))).toBe("a".repeat(30));
  });
  it("rejects empty, blank and 31 chars", () => {
    for (const raw of ["", "   ", "a".repeat(31)]) expect(() => nombreValido(raw)).toThrow();
  });
});

describe("repartoPorPersona (S3 S4 S8)", () => {
  it("splits a $9.000 pizza among 2 and 4 people exactly", () => {
    const dos = repartoPorPersona(personas("A", "B"), [item("pizza", 900000, ["p1", "p2"])]);
    expect(dos.personas.map((p) => p.subtotal)).toEqual([450000, 450000]);
    const cuatro = repartoPorPersona(personas("A", "B", "C", "D"), [item("pizza", 900000, ["p1", "p2", "p3", "p4"])]);
    expect(cuatro.personas.map((p) => p.subtotal)).toEqual([225000, 225000, 225000, 225000]);
  });

  it("splits cents with allocate in person order and the subtotals add up", () => {
    const r = repartoPorPersona(personas("A", "B", "C"), [item("x", 10000, ["p3", "p1", "p2"])]);
    expect(r.personas.map((p) => p.subtotal)).toEqual([3334, 3333, 3333]);
  });

  it("splits unassigned items among all people and lists them apart", () => {
    const r = repartoPorPersona3();
    expect(r.personas.map((p) => p.subtotal)).toEqual([3334, 3333, 3333]);
    expect(r.sinAsignar).toEqual([expect.objectContaining({ itemId: "u", neto: 10000 })]);
    expect(r.personas[0].items).toEqual([{ itemId: "u", nombre: "u", opciones: [], cantidad: 1, monto: 3334, compartido: true, bonificado: false, pagado: false, enProceso: false, falta: 3334 }]);
  });

  it("falta (T2): what each person still owes; paid, reserved-by-own-share and bonificado items owe nothing, and never more than is left", () => {
    const r = repartoPorPersona(personas("A", "B"), [
      item("x", 10000, ["p1", "p2"], { cubiertas: ["p1"], restante: 5000, enProceso: true }),
      item("y", 4000, ["p1"], { pagado: true }),
      item("z", 3000, ["p1", "p2"], { restante: 1000 }),
      item("b", 0, ["p1"]),
    ]);
    expect(r.personas.map((p) => p.falta)).toEqual([1000, 5000 + 1000]);
    expect(r.personas[0].items.map((i) => [i.itemId, i.falta, i.enProceso])).toEqual([["x", 0, true], ["y", 0, false], ["z", 1000, false], ["b", 0, false]]);
    expect(r.personas[1].items.map((i) => [i.itemId, i.falta])).toEqual([["x", 5000], ["z", 1000]]);
  });

  it("a bonificado item (net 0) adds nothing and is flagged", () => {
    const r = repartoPorPersona(personas("A", "B"), [item("b", 0, ["p1"]), item("u", 0)]);
    expect(r.personas.map((p) => p.subtotal)).toEqual([0, 0]);
    expect(r.personas[0].items).toEqual([expect.objectContaining({ itemId: "b", monto: 0, bonificado: true })]);
    expect(r.personas[1].items).toEqual([]);
    expect(r.sinAsignar).toEqual([expect.objectContaining({ itemId: "u", neto: 0, bonificado: true })]);
  });
});

function repartoPorPersona3() {
  return repartoPorPersona(personas("A", "B", "C"), [item("u", 10000)]);
}
