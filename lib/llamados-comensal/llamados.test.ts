import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import {
  TEXTO_ERROR_GENERICO,
  llamadosVisibles,
  mensajeDeLlamado,
  resolverCrear,
  textoEstado,
  validarTextoOtro,
} from "./llamados";

describe("textoEstado", () => {
  it("dice en rioplatense cada estado", () => {
    expect(textoEstado("activo")).toBe("Avisamos al mozo");
    expect(textoEstado("en_camino")).toBe("El mozo va para tu mesa");
    expect(textoEstado("atendido")).toBe("Atendido");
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
  it("cuenta el texto recortado, como el servidor", () => {
    expect(validarTextoOtro("  hola  ")).toEqual({ valido: true, texto: "hola", usados: 4, restantes: 76 });
  });
});

describe("llamadosVisibles", () => {
  const f = (id: string, estado: string, creadoEn: number) => ({ _id: id, estado, creadoEn });
  it("deja solo los pendientes (activo, en_camino), el más nuevo primero", () => {
    const r = llamadosVisibles<{ _id: string; estado: string; creadoEn: number }>([
      f("a", "atendido", 1),
      f("b", "activo", 2),
      f("c", "cancelado", 3),
      f("d", "en_camino", 4),
    ]);
    expect(r.map((x) => x._id)).toEqual(["d", "b"]);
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
