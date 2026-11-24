import { describe, expect, it } from "vitest";
import { agruparPorSector, esSaldoPendiente, estaBloqueada, tiempoAbierta, MENSAJE_SALDO_PENDIENTE } from "./mesas";
import { borrarCodigo, claveCodigo, guardarCodigo, leerCodigo, type Almacen } from "./codigo";

const mesa = (numero: number, sector: string | null) => ({ _id: `m${numero}`, numero, sector });

describe("agruparPorSector", () => {
  it("agrupa por sector, ordena por número y deja las mesas sin sector al final", () => {
    const grupos = agruparPorSector([mesa(5, null), mesa(3, "Terraza"), mesa(1, "Salón"), mesa(2, "Terraza")], "Sin sector");
    expect(grupos.map((g) => [g.nombre, g.mesas.map((m) => m.numero)])).toEqual([
      ["Salón", [1]],
      ["Terraza", [2, 3]],
      ["Sin sector", [5]],
    ]);
  });
  it("sin mesas sin sector no hay grupo extra y sin mesas no hay grupos", () => {
    expect(agruparPorSector([mesa(1, "A")], "x").map((g) => g.nombre)).toEqual(["A"]);
    expect(agruparPorSector([], "x")).toEqual([]);
  });
});

describe("tiempoAbierta", () => {
  it("formatea minutos y horas", () => {
    expect(tiempoAbierta(0, 30_000)).toBe("menos de 1 min");
    expect(tiempoAbierta(0, 5 * 60_000)).toBe("5 min");
    expect(tiempoAbierta(0, 60 * 60_000)).toBe("1 h");
    expect(tiempoAbierta(0, 135 * 60_000)).toBe("2 h 15 min");
    expect(tiempoAbierta(1000, 0)).toBe("menos de 1 min");
  });
});

describe("estaBloqueada", () => {
  it("solo si bloqueadaHasta es futuro", () => {
    expect(estaBloqueada(null, 10)).toBe(false);
    expect(estaBloqueada(10, 10)).toBe(false);
    expect(estaBloqueada(11, 10)).toBe(true);
  });
});

describe("esSaldoPendiente", () => {
  it("reconoce el mensaje R10", () => {
    expect(esSaldoPendiente(MENSAJE_SALDO_PENDIENTE)).toBe(true);
    expect(esSaldoPendiente("otro error")).toBe(false);
  });
});

function almacenFalso(): Almacen & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (k) => datos.get(k) ?? null,
    setItem: (k, v) => void datos.set(k, v),
    removeItem: (k) => void datos.delete(k),
  };
}

describe("código guardado", () => {
  it("guarda, lee y borra por sesión", () => {
    const a = almacenFalso();
    guardarCodigo(a, "s1", "123456");
    guardarCodigo(a, "s2", "654321");
    expect(leerCodigo(a, "s1")).toBe("123456");
    borrarCodigo(a, "s1");
    expect(leerCodigo(a, "s1")).toBeNull();
    expect(leerCodigo(a, "s2")).toBe("654321");
    expect(a.datos.has(claveCodigo("s2"))).toBe(true);
  });
  it("ignora valores que no son 6 dígitos y tolera almacenamiento roto", () => {
    const a = almacenFalso();
    a.setItem(claveCodigo("s1"), "abc");
    expect(leerCodigo(a, "s1")).toBeNull();
    const roto: Almacen = {
      getItem: () => { throw new Error("x"); },
      setItem: () => { throw new Error("x"); },
      removeItem: () => { throw new Error("x"); },
    };
    expect(leerCodigo(roto, "s1")).toBeNull();
    expect(() => guardarCodigo(roto, "s1", "123456")).not.toThrow();
    expect(() => borrarCodigo(roto, "s1")).not.toThrow();
    expect(leerCodigo(null, "s1")).toBeNull();
  });
});
