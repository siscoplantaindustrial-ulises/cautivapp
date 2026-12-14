import { describe, expect, it } from "vitest";
import { vistaPantalla } from "./vista";

const turno = { turnoId: "t" };
const carta: unknown[] = [];

describe("S4: qué vista muestra la pantalla", () => {
  it("sin cierre en curso: cargando, Abrir o vender según `actual` y `carta`", () => {
    expect(vistaPantalla({ cierre: null, turno: undefined, carta })).toBe("cargando");
    expect(vistaPantalla({ cierre: null, turno, carta: undefined })).toBe("cargando");
    expect(vistaPantalla({ cierre: null, turno: null, carta })).toBe("abrir");
    expect(vistaPantalla({ cierre: null, turno, carta })).toBe("vender");
  });
  it("confirmado el cierre nunca se ve Abrir, aunque `actual` ya sea null o todavía no haya turno devuelto", () => {
    for (const t of [turno, null, undefined]) {
      expect(vistaPantalla({ cierre: { fase: "cerrando" }, turno: t, carta })).toBe("cerrando");
      expect(vistaPantalla({ cierre: { fase: "cerrado", turnoId: "t" }, turno: t, carta: undefined })).toBe("listado");
    }
  });
  it("al volver (cierre null) con `actual` null aparece Abrir", () => {
    expect(vistaPantalla({ cierre: null, turno: null, carta })).toBe("abrir");
  });
});
