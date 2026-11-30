import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import {
  TEXTO_ERROR_GENERICO,
  VOY_VISIBLE_MS,
  llamadosVisibles,
  mensajeDeLlamado,
  resolverCrear,
  textoEstado,
  validarTextoOtro,
} from "./llamados";

describe("textoEstado", () => {
  it("dice en rioplatense cada estado", () => {
    expect(textoEstado("activo")).toBe("Avisamos al mozo");
    expect(textoEstado("atendido")).toBe("El mozo va para tu mesa");
    expect(textoEstado("cancelado")).toBe("Cancelado");
  });
});

describe("validarTextoOtro", () => {
  it("vacío o solo espacios no se puede enviar", () => {
    expect(validarTextoOtro("")).toMatchObject({ valido: false, usados: 0, restantes: 80 });
    expect(validarTextoOtro("   ").valido).toBe(false);
  });
  it("80 caracteres entra, 81 no", () => {
    expect(validarTextoOtro("a".repeat(80))).toMatchObject({ valido: true, restantes: 0 });
    expect(validarTextoOtro("a".repeat(81))).toMatchObject({ valido: false, restantes: -1 });
  });
  it("cuenta caracteres visibles: un emoji cuenta 1, como el servidor", () => {
    expect(validarTextoOtro("😀".repeat(80))).toMatchObject({ valido: true, usados: 80, restantes: 0 });
    expect(validarTextoOtro("😀".repeat(81)).valido).toBe(false);
  });
  it("cuenta el texto recortado, como el servidor", () => {
    expect(validarTextoOtro("  hola  ")).toEqual({ valido: true, texto: "hola", usados: 4, restantes: 76 });
  });
});

describe("llamadosVisibles", () => {
  const AHORA = 1_000_000;
  type F = { _id: string; estado: string; creadoEn: number; atendidoEn: number | null };
  const f = (id: string, estado: string, creadoEn: number, atendidoEn: number | null = null): F => ({ _id: id, estado, creadoEn, atendidoEn });
  const ids = (r: F[]) => r.map((x) => x._id);

  it("muestra los activos, el más nuevo primero, y nunca los cancelados", () => {
    expect(ids(llamadosVisibles([f("a", "activo", 1), f("b", "cancelado", 3), f("c", "activo", 2)], AHORA))).toEqual(["c", "a"]);
  });
  it("tras el Voy sigue visible hasta 2 minutos (inclusive) y después se oculta", () => {
    expect(VOY_VISIBLE_MS).toBe(120_000);
    expect(ids(llamadosVisibles([f("a", "atendido", 1, AHORA - 119_000)], AHORA))).toEqual(["a"]);
    expect(ids(llamadosVisibles([f("a", "atendido", 1, AHORA - VOY_VISIBLE_MS)], AHORA))).toEqual(["a"]);
    expect(llamadosVisibles([f("a", "atendido", 1, AHORA - VOY_VISIBLE_MS - 1)], AHORA)).toEqual([]);
  });
  it("de los atendidos muestra solo el último", () => {
    const r = llamadosVisibles([f("a", "atendido", 1, AHORA - 50_000), f("b", "atendido", 2, AHORA - 10_000)], AHORA);
    expect(ids(r)).toEqual(["b"]);
  });
  it("un atendido sin hora no se muestra", () => {
    expect(llamadosVisibles([f("a", "atendido", 1)], AHORA)).toEqual([]);
  });
  it("un llamado nuevo del mismo motivo convive con el atendido reciente", () => {
    const r = llamadosVisibles([f("viejo", "atendido", 1, AHORA - 5_000), f("nuevo", "activo", 2)], AHORA);
    expect(ids(r)).toEqual(["nuevo", "viejo"]);
  });
});

describe("resolverCrear", () => {
  it("creado", () => {
    expect(resolverCrear({ ok: true, id: "x", existente: false } as never)).toEqual({ tipo: "creado" });
  });
  it("duplicado: se muestra el existente", () => {
    expect(resolverCrear({ ok: true, id: "x", existente: true } as never)).toEqual({
      tipo: "existente",
      mensaje: "Ya avisamos al mozo por esto. Mirá el estado acá abajo.",
    });
  });
  it("muy seguido: mensaje y espera en segundos redondeada hacia arriba", () => {
    expect(
      resolverCrear({ ok: false, motivo: "muy_seguido", mensaje: "Esperá.", esperarMs: 12_001 }),
    ).toEqual({ tipo: "espera", mensaje: "Esperá.", segundos: 13 });
  });
});

describe("mensajeDeLlamado", () => {
  it("muestra el message del ConvexError", () => {
    expect(mensajeDeLlamado(new ConvexError({ code: "INVALID_TRANSITION", message: "Ese llamado ya no está pendiente." }))).toBe(
      "Ese llamado ya no está pendiente.",
    );
  });
  it("sin message o error desconocido: genérico", () => {
    expect(mensajeDeLlamado(new ConvexError({ code: "NOT_FOUND" }))).toBe(TEXTO_ERROR_GENERICO);
    expect(mensajeDeLlamado(new Error("boom"))).toBe(TEXTO_ERROR_GENERICO);
  });
});
