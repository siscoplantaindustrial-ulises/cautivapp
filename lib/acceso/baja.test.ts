import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { decidirBaja } from "./baja";

describe("decidirBaja: qué hacer con la cuenta de Clerk después de la mutation de Convex", () => {
  it("no es personal: se borra la cuenta de Clerk", () => {
    expect(decidirBaja({ ok: true, esPersonal: false })).toBe("borrar-clerk");
  });

  it("es personal: la cuenta de Clerk se conserva", () => {
    expect(decidirBaja({ ok: true, esPersonal: true })).toBe("conservar");
  });

  it("NOT_FOUND (ya no hay fila de users: un reintento tras la baja) se trata como no personal", () => {
    expect(decidirBaja({ ok: false, error: new ConvexError({ code: "NOT_FOUND" }) })).toBe("borrar-clerk");
  });

  it.each([
    ["UNAUTHENTICATED", new ConvexError({ code: "UNAUTHENTICATED" })],
    ["INTERNAL", new ConvexError({ code: "INTERNAL" })],
    ["un error cualquiera", new Error("boom")],
    ["algo que no es un error", "NOT_FOUND"],
    ["datos sin code", new ConvexError({ message: "x" })],
  ])("%s: falla y no se borra nada en Clerk", (_n, error) => {
    expect(decidirBaja({ ok: false, error })).toBe("fallar");
  });
});
