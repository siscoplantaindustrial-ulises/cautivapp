import { describe, expect, it } from "vitest";
import {
  accionesDe,
  agregarFranja,
  agregarGuarnicion,
  agruparPorFranja,
  convertirDia,
  convertirPlato,
  esEditable,
  etiquetaFranja,
  moverFecha,
  quitarFranja,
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

describe("agruparPorFranja", () => {
  const p = (id: string, desde: string, hasta: string) => ({ id, franja: { desde, hasta } });
  it("agrupa por franja conservando el orden", () => {
    const g = agruparPorFranja([p("a", "12:00", "12:30"), p("b", "12:00", "12:30"), p("c", "13:00", "13:30")]);
    expect(g.map((x) => [x.etiqueta, x.pedidos.map((y) => y.id)])).toEqual([
      ["12:00–12:30", ["a", "b"]],
      ["13:00–13:30", ["c"]],
    ]);
  });
  it("sin pedidos no hay grupos", () => {
    expect(agruparPorFranja([])).toEqual([]);
  });
  it("etiqueta de franja", () => {
    expect(etiquetaFranja({ desde: "12:00", hasta: "13:00" })).toBe("12:00–13:00");
  });
});

describe("franjas y guarniciones", () => {
  it("agrega una franja nueva y quita por posición", () => {
    const f = agregarFranja([{ desde: "12:00", hasta: "13:00" }]);
    expect(f).toHaveLength(2);
    expect(f[1].desde > "12:59").toBe(true);
    expect(quitarFranja(f, 0)).toEqual([f[1]]);
  });
  it("agrega guarniciones sin repetir (sin distinguir mayúsculas) ni vacías", () => {
    expect(agregarGuarnicion(["Puré"], "  ensalada ")).toEqual(["Puré", "ensalada"]);
    expect(agregarGuarnicion(["Puré"], "puré")).toEqual(["Puré"]);
    expect(agregarGuarnicion(["Puré"], "   ")).toEqual(["Puré"]);
    expect(quitarGuarnicion(["a", "b"], 0)).toEqual(["b"]);
  });
});

describe("convertirDia", () => {
  it("devuelve cierre y franjas", () => {
    const r = convertirDia({ cierre: "11:00", franjas: [{ desde: "12:00", hasta: "13:00" }] });
    expect(r).toEqual({ ok: true, valor: { cierre: "11:00", franjas: [{ desde: "12:00", hasta: "13:00" }] } });
  });
  it("espeja S11: cierre anterior a la primera franja", () => {
    const r = convertirDia({ cierre: "12:00", franjas: [{ desde: "12:00", hasta: "13:00" }] });
    expect(r).toEqual({ ok: false, mensaje: "El cierre tiene que ser anterior a la primera franja de retiro." });
  });
  it("exige al menos una franja", () => {
    expect(convertirDia({ cierre: "11:00", franjas: [] })).toEqual({
      ok: false,
      mensaje: "Cargá al menos una franja de retiro.",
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
