import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { alternativasDeError, convertirReserva, type FormReserva } from "./formulario";

const VENTANA = { desde: "20:00", hasta: "22:00" };

const base: FormReserva = { fecha: "2026-11-19", hora: "20:00", personas: "4", nombre: " Ana Pérez ", telefono: "11 5555-1234", observaciones: "" };

describe("convertirReserva", () => {
  it("arma lo que espera reservasPanel:crear, sin observaciones vacías", () => {
    expect(convertirReserva(base, VENTANA)).toEqual({
      ok: true,
      valor: { fecha: "2026-11-19", hora: "20:00", personas: 4, nombre: "Ana Pérez", telefono: "11 5555-1234" },
    });
    expect(convertirReserva({ ...base, observaciones: " sin gluten " }, VENTANA)).toMatchObject({ ok: true, valor: { observaciones: "sin gluten" } });
  });
  it.each([
    [{ hora: "" }, "hora de la reserva"],
    [{ hora: "19:59" }, "entre 20:00 y 22:00"],
    [{ hora: "22:01" }, "entre 20:00 y 22:00"],
    [{ fecha: "" }, "fecha"],
    [{ personas: "0" }, "personas"],
    [{ personas: "41" }, "personas"],
    [{ personas: "2,5" }, "personas"],
    [{ personas: "" }, "personas"],
    [{ nombre: "A" }, "nombre"],
    [{ telefono: "  " }, "teléfono"],
    [{ observaciones: "x".repeat(301) }, "300"],
  ])("rechaza %j", (over, palabra) => {
    const r = convertirReserva({ ...base, ...over }, VENTANA);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.mensaje).toContain(palabra);
  });
});

describe("hora dentro de la ventana", () => {
  it("20:00, 21:37 y 22:00 valen; sin ventana cargada decide el servidor", () => {
    for (const hora of ["20:00", "21:37", "22:00"]) expect(convertirReserva({ ...base, hora }, VENTANA).ok).toBe(true);
    expect(convertirReserva({ ...base, hora: "23:30" }, null).ok).toBe(true);
  });
});

describe("alternativasDeError", () => {
  it("lee las noches cercanas del error sin cupo", () => {
    const e = new ConvexError({ code: "CONFLICT", message: "No hay lugar", alternativas: [{ fecha: "2026-11-20" }] });
    expect(alternativasDeError(e)).toEqual([{ fecha: "2026-11-20" }]);
  });
  it("nunca pasa un conteo de mesas, aunque venga", () => {
    const e = new ConvexError({ alternativas: [{ fecha: "2026-11-20", libre: 12, mesas: 3 }] });
    expect(alternativasDeError(e)).toEqual([{ fecha: "2026-11-20" }]);
  });
  it("devuelve vacío con otros errores o datos mal formados", () => {
    expect(alternativasDeError(new Error("x"))).toEqual([]);
    expect(alternativasDeError(new ConvexError({ code: "CONFLICT", message: "m" }))).toEqual([]);
    expect(alternativasDeError(new ConvexError({ alternativas: [{ libre: "x" }, null, { fecha: "2026-11-19" }] }))).toEqual([
      { fecha: "2026-11-19" },
    ]);
  });
});
