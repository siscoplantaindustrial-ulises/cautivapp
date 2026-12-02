import { describe, expect, it } from "vitest";
import {
  accionesDe,
  agregarGuarnicion,
  convertirConfig,
  convertirPlato,
  esEditable,
  etiquetaFranja,
  moverFecha,
  quitarGuarnicion,
  hoyDelBar,
} from "./logica";

const ZONA = "America/Argentina/Buenos_Aires";

describe("días", () => {
  it("hoy es el día del bar, no el UTC", () => {
    // 01:00 UTC del 20/11 = 22:00 del 19/11 en Buenos Aires
    expect(hoyDelBar(Date.UTC(2026, 10, 20, 1, 0), ZONA)).toBe("2026-11-19");
  });
  it("mueve días y semanas, cruzando mes y año", () => {
    expect(moverFecha("2026-11-30", 1)).toBe("2026-12-01");
    expect(moverFecha("2026-01-01", -1)).toBe("2025-12-31");
    expect(moverFecha("2026-11-19", 7)).toBe("2026-11-26");
  });
  it("un día pasado es de solo lectura; hoy y futuros se editan", () => {
    expect(esEditable("2026-11-18", "2026-11-19")).toBe(false);
    expect(esEditable("2026-11-19", "2026-11-19")).toBe(true);
    expect(esEditable("2026-11-20", "2026-11-19")).toBe(true);
  });
});

describe("accionesDe", () => {
  const todos = ["orders.read", "orders.prepare", "orders.cancel"];
  it("aceptado: listo y cancelar", () => {
    expect(accionesDe("aceptado", todos)).toEqual(["listo", "cancelar"]);
  });
  it("listo: entregar y cobrar", () => {
    expect(accionesDe("listo", todos)).toEqual(["entregar"]);
  });
  it("entregado y cancelado no tienen acciones", () => {
    expect(accionesDe("entregado", todos)).toEqual([]);
    expect(accionesDe("cancelado", todos)).toEqual([]);
  });
  it("solo muestra lo que el permiso habilita", () => {
    expect(accionesDe("aceptado", ["orders.read", "orders.prepare"])).toEqual(["listo"]);
    expect(accionesDe("aceptado", ["orders.read", "orders.cancel"])).toEqual(["cancelar"]);
    expect(accionesDe("listo", ["orders.read", "orders.prepare"])).toEqual([]);
    expect(accionesDe("aceptado", ["orders.read"])).toEqual([]);
  });
});

describe("etiquetaFranja", () => {
  it("etiqueta de franja", () => {
    expect(etiquetaFranja({ desde: "12:00", hasta: "13:00" })).toBe("12:00–13:00");
  });
});

describe("guarniciones", () => {
  it("agrega guarniciones sin repetir (sin distinguir mayúsculas) ni vacías", () => {
    expect(agregarGuarnicion(["Puré"], "  ensalada ")).toEqual(["Puré", "ensalada"]);
    expect(agregarGuarnicion(["Puré"], "puré")).toEqual(["Puré"]);
    expect(agregarGuarnicion(["Puré"], "   ")).toEqual(["Puré"]);
    expect(quitarGuarnicion(["a", "b"], 0)).toEqual(["b"]);
  });
});

describe("convertirConfig", () => {
  it("devuelve cierre y la franja única", () => {
    expect(convertirConfig({ cierre: "11:00", desde: "12:00", hasta: "14:00" })).toEqual({
      ok: true,
      valor: { cierre: "11:00", retiro: { desde: "12:00", hasta: "14:00" } },
    });
  });
  it("espeja S11: cierre anterior al inicio de la franja", () => {
    expect(convertirConfig({ cierre: "12:00", desde: "12:00", hasta: "14:00" })).toEqual({
      ok: false,
      mensaje: "El cierre tiene que ser anterior al inicio de la franja de retiro.",
    });
  });
  it("la franja termina después de empezar", () => {
    expect(convertirConfig({ cierre: "11:00", desde: "14:00", hasta: "12:00" })).toEqual({
      ok: false,
      mensaje: "La franja de retiro tiene que terminar después de empezar.",
    });
  });
  it("las horas se escriben HH:MM", () => {
    expect(convertirConfig({ cierre: "", desde: "12:00", hasta: "14:00" })).toEqual({
      ok: false,
      mensaje: "Revisá las horas: usá el formato HH:MM.",
    });
  });
});

describe("convertirPlato", () => {
  const base = { nombre: " Milanesa ", descripcion: "", precio: "1.500,50", cupo: "20", guarniciones: ["Puré"] };
  it("pesos a centavos enteros, sin ×100 de más", () => {
    expect(convertirPlato(base)).toEqual({
      ok: true,
      valor: { nombre: "Milanesa", precio: 150_050, cupo: 20, guarniciones: ["Puré"] },
    });
    const r = convertirPlato({ ...base, precio: "1500", descripcion: " con papas " });
    expect(r).toEqual({
      ok: true,
      valor: { nombre: "Milanesa", descripcion: "con papas", precio: 150_000, cupo: 20, guarniciones: ["Puré"] },
    });
  });
  it("precio inválido o cero", () => {
    const msg = "El precio tiene que ser un monto mayor a cero.";
    expect(convertirPlato({ ...base, precio: "abc" })).toEqual({ ok: false, mensaje: msg });
    expect(convertirPlato({ ...base, precio: "0" })).toEqual({ ok: false, mensaje: msg });
  });
  it("cupo entero ≥ 1", () => {
    const msg = "El cupo tiene que ser un número entero mayor o igual a 1.";
    for (const cupo of ["0", "1.5", "", "-2", "x"]) {
      expect(convertirPlato({ ...base, cupo })).toEqual({ ok: false, mensaje: msg });
    }
  });
  it("nombre corto", () => {
    expect(convertirPlato({ ...base, nombre: "a" })).toEqual({
      ok: false,
      mensaje: "El nombre del plato tiene que tener entre 2 y 60 caracteres.",
    });
  });
});
