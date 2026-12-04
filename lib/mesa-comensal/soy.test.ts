import { describe, expect, it } from "vitest";
import { borrarSoy, claveSoy, guardarSoy, leerSoy, nombreDePersona, soyVigente } from "./soy";

const memoria = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe("«Soy …»: se recuerda en el dispositivo, por acceso", () => {
  it("guarda y lee por qrId; otro acceso no lo ve", () => {
    const a = memoria();
    guardarSoy(a, "qr1", "p1");
    expect(leerSoy(a, "qr1")).toBe("p1");
    expect(leerSoy(a, "qr2")).toBeNull();
    expect(claveSoy("qr1")).not.toBe(claveSoy("qr2"));
  });
  it("borrar lo olvida", () => {
    const a = memoria();
    guardarSoy(a, "qr1", "p1");
    borrarSoy(a, "qr1");
    expect(leerSoy(a, "qr1")).toBeNull();
  });
  it("sin almacenamiento disponible no rompe", () => {
    const roto = {
      getItem: () => {
        throw new Error("x");
      },
      setItem: () => {
        throw new Error("x");
      },
      removeItem: () => {
        throw new Error("x");
      },
    };
    expect(leerSoy(roto, "qr1")).toBeNull();
    expect(() => guardarSoy(roto, "qr1", "p1")).not.toThrow();
    expect(() => borrarSoy(roto, "qr1")).not.toThrow();
  });
  it("solo vale si la persona sigue en la mesa", () => {
    expect(soyVigente("p1", [{ id: "p1" }, { id: "p2" }])).toBe("p1");
    expect(soyVigente("p9", [{ id: "p1" }])).toBeNull();
    expect(soyVigente(null, [{ id: "p1" }])).toBeNull();
  });
});

describe("S2: nombre nuevo desde el teléfono", () => {
  it("se recorta, no queda vacío y tiene hasta 30 caracteres", () => {
    expect(nombreDePersona("  María ")).toBe("María");
    expect(nombreDePersona("   ")).toBeNull();
    expect(nombreDePersona("a".repeat(30))).toHaveLength(30);
    expect(nombreDePersona("a".repeat(31))).toBeNull();
  });

  it("cuenta caracteres visibles: 20 emojis entran, 31 no", () => {
    expect(nombreDePersona("😀".repeat(20))).toBe("😀".repeat(20));
    expect(nombreDePersona("😀".repeat(30))).toBe("😀".repeat(30));
    expect(nombreDePersona("😀".repeat(31))).toBeNull();
  });
});
