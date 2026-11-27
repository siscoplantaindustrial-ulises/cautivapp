import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { alternativasDeError, convertirReserva, type FormReserva } from "./formulario";

const base: FormReserva = { fecha: "2026-11-19", hora: "20:00", personas: "4", nombre: " Ana Pérez ", telefono: "11 5555-1234", observaciones: "" };

describe("convertirReserva", () => {
  it("arma lo que espera reservasPanel:crear, sin observaciones vacías", () => {
    expect(convertirReserva(base)).toEqual({
      ok: true,
      valor: { fecha: "2026-11-19", hora: "20:00", personas: 4, nombre: "Ana Pérez", telefono: "11 5555-1234" },
    });
    expect(convertirReserva({ ...base, observaciones: " sin gluten " })).toMatchObject({ ok: true, valor: { observaciones: "sin gluten" } });
  });
  it.each([
    [{ hora: "" }, "franja"],
    [{ fecha: "" }, "fecha"],
    [{ personas: "0" }, "personas"],
    [{ personas: "41" }, "personas"],
    [{ personas: "2,5" }, "personas"],
    [{ personas: "" }, "personas"],
    [{ nombre: "A" }, "nombre"],
    [{ telefono: "  " }, "teléfono"],
    [{ observaciones: "x".repeat(301) }, "300"],
  ])("rechaza %j", (over, palabra) => {
    const r = convertirReserva({ ...base, ...over });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.mensaje).toContain(palabra);
  });
});

describe("alternativasDeError", () => {
  it("lee las franjas cercanas del error sin cupo", () => {
    const e = new ConvexError({ code: "CONFLICT", message: "No hay lugar", alternativas: [{ fecha: "2026-11-19", hora: "21:30", libre: 12 }] });
    expect(alternativasDeError(e)).toEqual([{ fecha: "2026-11-19", hora: "21:30", libre: 12 }]);
  });
  it("devuelve vacío con otros errores o datos mal formados", () => {
    expect(alternativasDeError(new Error("x"))).toEqual([]);
    expect(alternativasDeError(new ConvexError({ code: "CONFLICT", message: "m" }))).toEqual([]);
    expect(alternativasDeError(new ConvexError({ alternativas: [{ hora: 1 }, null, { fecha: "2026-11-19", hora: "21:30", libre: 3 }] }))).toEqual([
      { fecha: "2026-11-19", hora: "21:30", libre: 3 },
    ]);
  });
});
