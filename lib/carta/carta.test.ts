import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { etiquetaDisponibilidad, horaDelBar } from "./disponibilidad";
import { centavosATexto, formatearPesos, parsearPesos, parsearPorcentaje } from "./dinero";
import { codigoDeError } from "./errores";
import { MAX_BYTES_FOTO, validarFoto } from "./foto";
import { mover } from "./orden";

describe("parsearPesos", () => {
  it.each([
    ["1500", 150000],
    ["1.500", 150000],
    ["1.500,50", 150050],
    ["1500.5", 150050],
    ["1500,5", 150050],
    ["1500,05", 150005],
    ["$ 1.500", 150000],
    ["0,5", 50],
    [",5", 50],
    ["12.345.678,9", 1234567890],
    ["0", 0],
  ])("%s → %s centavos", (texto, centavos) => {
    expect(parsearPesos(texto)).toBe(centavos);
  });

  it.each(["", "  ", "abc", "-5", "1,2,3", "1.5.5", "1500,555", "1500.555.5", "12a", "1.50.0", ",", "1.5000", "99999999999999999999"])(
    "%j es inválido",
    (texto) => {
      expect(parsearPesos(texto)).toBeNull();
    },
  );
});

describe("formatearPesos / centavosATexto", () => {
  it("formatea en pesos argentinos, con centavos solo si hay", () => {
    expect(formatearPesos(150000)).toBe("$ 1.500");
    expect(formatearPesos(150050)).toBe("$ 1.500,50");
    expect(formatearPesos(5)).toBe("$ 0,05");
    expect(formatearPesos(123456700)).toBe("$ 1.234.567");
  });
  it("centavosATexto vuelve a parsearse al mismo valor", () => {
    for (const c of [100, 150050, 5, 99999]) expect(parsearPesos(centavosATexto(c))).toBe(c);
    expect(centavosATexto(150000)).toBe("1500");
    expect(centavosATexto(150050)).toBe("1500,50");
  });
});

describe("parsearPorcentaje", () => {
  it.each([
    ["12", 12],
    ["12,5", 12.5],
    ["-5", -5],
    ["100", 100],
    ["-90", -90],
  ])("%s → %s", (t, n) => expect(parsearPorcentaje(t)).toBe(n));
  it.each(["", "0", "abc", "101", "-91", "12,345", "1e2"])("%j es inválido", (t) => expect(parsearPorcentaje(t)).toBeNull());
});

describe("validarFoto", () => {
  it("acepta jpg, png y webp hasta 5 MB inclusive", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp"]) {
      expect(validarFoto({ type, size: MAX_BYTES_FOTO })).toBeNull();
    }
  });
  it("rechaza otro tipo y más de 5 MB", () => {
    expect(validarFoto({ type: "image/gif", size: 10 })).toBe("tipo");
    expect(validarFoto({ type: "", size: 10 })).toBe("tipo");
    expect(validarFoto({ type: "image/png", size: MAX_BYTES_FOTO + 1 })).toBe("tamano");
  });
});

describe("etiquetaDisponibilidad", () => {
  const t = { disponible: "Disponible", agotadoHasta: "Agotado hasta {hora}", hastaNuevoAviso: "Agotado hasta nuevo aviso" };
  const zona = "America/Argentina/Buenos_Aires";
  it("disponible", () => {
    expect(etiquetaDisponibilidad({ disponible: true, agotadoHasta: null, hastaNuevoAviso: false }, zona, t)).toBe("Disponible");
  });
  it("agotado hasta la hora del bar (no la del dispositivo)", () => {
    const cuatro = Date.UTC(2026, 0, 15, 7, 0); // 04:00 en Buenos Aires (UTC-3)
    expect(horaDelBar(cuatro, zona)).toBe("04:00");
    expect(etiquetaDisponibilidad({ disponible: false, agotadoHasta: cuatro, hastaNuevoAviso: false }, zona, t)).toBe("Agotado hasta 04:00");
  });
  it("hasta nuevo aviso", () => {
    expect(
      etiquetaDisponibilidad({ disponible: false, agotadoHasta: Number.MAX_SAFE_INTEGER, hastaNuevoAviso: true }, zona, t),
    ).toBe("Agotado hasta nuevo aviso");
  });
});

describe("mover / codigoDeError", () => {
  it("mueve un lugar y no se pasa de los extremos", () => {
    expect(mover(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
    expect(mover(["a", "b", "c"], 1, 1)).toEqual(["a", "c", "b"]);
    expect(mover(["a", "b"], 0, -1)).toBeNull();
    expect(mover(["a", "b"], 1, 1)).toBeNull();
  });
  it("codigoDeError lee el code de un ConvexError", () => {
    expect(codigoDeError(new ConvexError({ code: "CONFLICT" }))).toBe("CONFLICT");
    expect(codigoDeError(new ConvexError("x"))).toBeNull();
    expect(codigoDeError(new Error("x"))).toBeNull();
  });
});
