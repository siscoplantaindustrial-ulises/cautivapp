import { ConvexError } from "convex/values";

export type ResultadoBaja = { ok: true; esPersonal: boolean } | { ok: false; error: unknown };

/**
 * Qué hacer con la cuenta de Clerk tras pedir la baja en Convex (L6).
 * - `esPersonal`: la cuenta se conserva (el personal sigue ingresando).
 * - NOT_FOUND: ya no hay fila de `users`, o sea un reintento después de una baja que
 *   Convex completó; el personal siempre tiene esa fila, así que no es personal.
 * - Cualquier otro error: no se borra nada en Clerk.
 */
export function decidirBaja(resultado: ResultadoBaja): "borrar-clerk" | "conservar" | "fallar" {
  if (resultado.ok) return resultado.esPersonal ? "conservar" : "borrar-clerk";
  const { error } = resultado;
  if (error instanceof ConvexError) {
    const data: unknown = error.data;
    if (typeof data === "object" && data !== null && (data as { code?: unknown }).code === "NOT_FOUND") {
      return "borrar-clerk";
    }
  }
  return "fallar";
}
