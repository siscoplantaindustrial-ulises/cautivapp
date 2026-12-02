import { ConvexError } from "convex/values";
import type { MensajesApi } from "@/bars";

/**
 * Mensaje para mostrar de un error del servidor. Los `ConvexError` con `message`
 * (ADR-007) se muestran tal cual vienen; los que traen solo `code` usan el texto
 * del bar; cualquier otra cosa, el genérico. Nunca se muestran internos.
 */
export function mensajeDeError(error: unknown, mensajes: MensajesApi): string {
  if (error instanceof ConvexError) {
    const data: unknown = error.data;
    if (typeof data === "object" && data !== null) {
      const { message, code } = data as { message?: unknown; code?: unknown };
      if (typeof message === "string" && message !== "") return message;
      if (typeof code === "string" && Object.hasOwn(mensajes, code) && code !== "otro") {
        return mensajes[code as keyof MensajesApi];
      }
    }
  }
  return mensajes.otro;
}
