import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { bars } from "@/bars";
import { mensajeDeError } from "./errores";

const { erroresApi } = Object.values(bars)[0].copy;

describe("mensajeDeError", () => {
  it("shows the server message as returned", () => {
    const e = new ConvexError({ code: "FORBIDDEN", message: "No podés otorgar permisos que no tenés." });
    expect(mensajeDeError(e, erroresApi)).toBe("No podés otorgar permisos que no tenés.");
  });
  it("falls back to the text of the code when there is no message", () => {
    expect(mensajeDeError(new ConvexError({ code: "CONFLICT" }), erroresApi)).toBe(erroresApi.CONFLICT);
  });
  it("uses the generic text for unknown codes and foreign errors", () => {
    expect(mensajeDeError(new ConvexError({ code: "RARO" }), erroresApi)).toBe(erroresApi.otro);
    expect(mensajeDeError(new Error("[Request ID: x] Server Error"), erroresApi)).toBe(erroresApi.otro);
    expect(mensajeDeError(new ConvexError("texto"), erroresApi)).toBe(erroresApi.otro);
    expect(mensajeDeError(undefined, erroresApi)).toBe(erroresApi.otro);
  });
});
