import { describe, expect, it } from "vitest";
import { accionDe, enOrden, esTransicionInvalida, llamadosNuevos, motivoTexto, tiempoDesde } from "./llamados";

const MIN = 60_000;

describe("accionDe", () => {
  it("activo ofrece Voy, en_camino ofrece Atendido (S3)", () => {
    expect(accionDe("activo")).toBe("voy");
    expect(accionDe("en_camino")).toBe("atendido");
  });
  it("los estados cerrados no ofrecen acción", () => {
    expect(accionDe("atendido")).toBeNull();
    expect(accionDe("cancelado")).toBeNull();
  });
});

describe("llamadosNuevos", () => {
  const l = (id: string, estado: "activo" | "en_camino") => ({ _id: id, estado });
  it("la primera lectura es la línea de base: nada suena", () => {
    expect(llamadosNuevos(null, [l("a", "activo")])).toEqual([]);
  });
  it("un activo que no estaba suena", () => {
    expect(llamadosNuevos(new Set(["a"]), [l("a", "activo"), l("b", "activo")])).toEqual(["b"]);
  });
  it("un en_camino que no estaba no suena (otro mozo ya respondió)", () => {
    expect(llamadosNuevos(new Set(), [l("b", "en_camino")])).toEqual([]);
  });
  it("un llamado que pasa de activo a en_camino y vuelve a verse no repite el sonido", () => {
    expect(llamadosNuevos(new Set(["a"]), [l("a", "en_camino")])).toEqual([]);
  });
});

describe("tiempoDesde", () => {
  it("menos de un minuto", () => {
    expect(tiempoDesde(1_000, 1_000 + 59_000)).toBe("hace menos de 1 min");
  });
  it("minutos", () => {
    expect(tiempoDesde(0, 5 * MIN + 10)).toBe("hace 5 min");
  });
  it("un reloj atrasado no da negativos", () => {
    expect(tiempoDesde(10_000, 0)).toBe("hace menos de 1 min");
  });
});

describe("motivoTexto", () => {
  it("usa el rótulo del motivo", () => {
    expect(motivoTexto("pedir_cuenta", null)).toBe("Pedir la cuenta");
  });
  it("otro agrega el texto", () => {
    expect(motivoTexto("otro", "una servilleta")).toBe("Otro: una servilleta");
  });
  it("otro sin texto queda solo con el rótulo", () => {
    expect(motivoTexto("otro", null)).toBe("Otro");
  });
});

describe("enOrden", () => {
  it("el más viejo primero, sin mutar la entrada", () => {
    const entrada = [{ creadoEn: 3 }, { creadoEn: 1 }, { creadoEn: 2 }];
    expect(enOrden(entrada).map((c) => c.creadoEn)).toEqual([1, 2, 3]);
    expect(entrada[0].creadoEn).toBe(3);
  });
});

describe("esTransicionInvalida", () => {
  it("reconoce INVALID_TRANSITION de un ConvexError", () => {
    expect(esTransicionInvalida({ data: { code: "INVALID_TRANSITION", message: "x" } })).toBe(true);
  });
  it("otros errores no", () => {
    expect(esTransicionInvalida({ data: { code: "FORBIDDEN" } })).toBe(false);
    expect(esTransicionInvalida(new Error("x"))).toBe(false);
    expect(esTransicionInvalida(null)).toBe(false);
  });
});
