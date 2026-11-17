import { ConvexError } from "convex/values";

/**
 * Error codes of the tenancy layer. The payload is only `{ code }` (plus a fixed
 * message for FORBIDDEN): never ids, slugs or any hint of what exists (ADR-006, D5).
 */
export type TenancyCode =
  | "UNAUTHENTICATED"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "TENANT_SUSPENDED"
  | "CONFLICT"
  | "INVALID_ARGUMENT"
  | "INTERNAL";

export function tenancyError(code: TenancyCode) {
  if (code === "FORBIDDEN") {
    return new ConvexError({ code, message: "No tenés permiso para esto" });
  }
  return new ConvexError({ code });
}
