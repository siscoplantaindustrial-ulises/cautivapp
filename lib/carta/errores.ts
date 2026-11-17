import { ConvexError } from "convex/values";

/** Código de un error del servidor (`CONFLICT`, `INVALID_INPUT`…), o `null` si no es uno de los nuestros. */
export function codigoDeError(error: unknown): string | null {
  if (!(error instanceof ConvexError)) return null;
  const data: unknown = error.data;
  if (typeof data !== "object" || data === null) return null;
  const { code } = data as { code?: unknown };
  return typeof code === "string" ? code : null;
}
