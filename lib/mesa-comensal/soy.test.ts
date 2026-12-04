import { describe, expect, it } from "vitest";
import type { Cuenta } from "@/convex/_lib/cuenta";
import { accionDeReclamo, accionDeSegmento, borrarSoy, duenoDeItem, claveSoy, guardarSoy, leerSoy, nombreDePersona, soyVigente, vistaDeReclamo } from "./soy";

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

describe("S3: reclamar o compartir un ítem", () => {
  it("la acción suma si la persona no está y quita si ya está", () => {
    expect(accionDeReclamo(["p1"], "p2")).toBe("sumar");
    expect(accionDeReclamo(["p1", "p2"], "p2")).toBe("quitar");
    expect(accionDeReclamo([], "p1")).toBe("sumar");
  });

  const item = (o: object = {}) => ({ anulado: false as const, nombre: "Pizza", opciones: [], cantidad: 1, precioUnitario: 900, subtotal: 900, descuento: 0, pagado: false, itemId: "i1", libre: { numerador: 1, denominador: 1 }, ...o });
  const cuenta = (items: object[], asignada: string[] = []) =>
    ({
      items,
      consumo: 900,
      descuentos: 0,
      pagado: 0,
      enProceso: 0,
      saldo: 900,
      porPersona: {
        personas: [
          { id: "p1", nombre: "Ana", subtotal: 900, falta: 900, items: asignada.includes("p1") ? [{ itemId: "i1" }] : [] },
          { id: "p2", nombre: "Beto", subtotal: 0, falta: 0, items: asignada.includes("p2") ? [{ itemId: "i1" }] : [] },
        ],
        sinAsignar: asignada.length === 0 ? [{ itemId: "i1" }] : [],
      },
    }) as unknown as Cuenta;

  it("un ítem libre se puede cambiar y dice si es de «soy»", () => {
    const c = cuenta([item()], ["p1"]);
    expect(vistaDeReclamo(c, "i1", "p1")).toEqual({ puedeCambiar: true, esMio: true, personaIds: ["p1"] });
    expect(vistaDeReclamo(c, "i1", "p2")).toEqual({ puedeCambiar: true, esMio: false, personaIds: ["p1"] });
    expect(vistaDeReclamo(c, "i1", null).esMio).toBe(false);
  });
  it("pagado, en proceso o con una fracción tomada queda bloqueado", () => {
    expect(vistaDeReclamo(cuenta([item({ pagado: true })]), "i1", null).puedeCambiar).toBe(false);
    expect(vistaDeReclamo(cuenta([item({ enProceso: true })]), "i1", null).puedeCambiar).toBe(false);
    expect(vistaDeReclamo(cuenta([item({ libre: { numerador: 1, denominador: 2 } })]), "i1", null).puedeCambiar).toBe(false);
  });
  it("un ítem desconocido no se puede cambiar", () => {
    expect(vistaDeReclamo(cuenta([item()]), "otro", "p1")).toEqual({ puedeCambiar: false, esMio: false, personaIds: [] });
  });
});

describe("S3: dueño del ítem (Es mío / Es de la mesa)", () => {
  it("mío aunque se comparta, de la mesa si nadie lo tiene, de otros si solo lo tienen otros", () => {
    expect(duenoDeItem({ esMio: true, personaIds: ["p1", "p2"] })).toBe("mio");
    expect(duenoDeItem({ esMio: false, personaIds: [] })).toBe("mesa");
    expect(duenoDeItem({ esMio: false, personaIds: ["p2"] })).toBe("otros");
  });
  it("tocar la opción ya presionada no hace nada; la otra reclama o suelta", () => {
    expect(accionDeSegmento("mio", "mio")).toBeNull();
    expect(accionDeSegmento("mesa", "mesa")).toBeNull();
    expect(accionDeSegmento("mesa", "mio")).toBe("sumar");
    expect(accionDeSegmento("otros", "mio")).toBe("sumar");
    expect(accionDeSegmento("mio", "mesa")).toBe("quitar");
    expect(accionDeSegmento("otros", "mesa")).toBeNull();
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
