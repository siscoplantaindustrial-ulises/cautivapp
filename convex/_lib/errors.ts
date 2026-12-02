import { ConvexError } from "convex/values";

/**
 * Error codes of the access layer (ADR-007). The payload is `{ code }` plus a
 * fixed Spanish message only where ADR-007 defines one: never ids, emails or
 * any hint of what exists.
 */
export type AccessCode =
  | "UNAUTHENTICATED"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "CONFLICT"
  | "INVALID_INPUT"
  | "INVALID_TRANSITION"
  | "INTERNAL";

/** Exact messages of ADR-007. */
export const MESSAGES = {
  noPermission: "No tenés permiso para esto",
  grant: "No podés otorgar permisos que no tenés.",
  self: "No podés modificar tu propia membresía.",
  higher: "No podés modificar a alguien con más permisos que vos.",
  lastOwner: "Tiene que quedar al menos un dueño activo.",
  systemRole: "El rol Dueño es de sistema y no se puede editar.",
} as const;

export function accessError(code: AccessCode, message?: string) {
  return new ConvexError(message === undefined ? { code } : { code, message });
}
