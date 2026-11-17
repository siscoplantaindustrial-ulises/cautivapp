/**
 * Marks put on registered functions so a test (not human review) can tell which
 * ones went through a tenancy wrapper (ADR-006). Registered functions are
 * objects/functions; the marker is a plain property next to `isQuery` & co.
 */
export type TenancyMarker =
  | { kind: "wrapper"; wrapper: string; permission: string }
  | { kind: "identity" };

const KEY = "__tenancy";

function put<F>(fn: F, marker: TenancyMarker): F {
  Object.defineProperty(fn, KEY, { value: marker, enumerable: false, configurable: false });
  return fn;
}

export const markWrapped = <F>(fn: F, wrapper: string, permission: string): F =>
  put(fn, { kind: "wrapper", wrapper, permission });

/**
 * For functions that resolve identity themselves (selectTenant, tenant creation
 * CLI, the action resolvers). Only valid if listed in the exact list of
 * `convex/tenants/wrapper-coverage.test.ts`.
 */
export const markIdentityLevel = <F>(fn: F): F => put(fn, { kind: "identity" });

export function getTenancyMarker(fn: unknown): TenancyMarker | undefined {
  if (typeof fn !== "function" && (typeof fn !== "object" || fn === null)) return undefined;
  return (fn as Record<string, TenancyMarker | undefined>)[KEY];
}

export const isTenancyWrapped = (fn: unknown) => getTenancyMarker(fn)?.kind === "wrapper";
export const isIdentityLevel = (fn: unknown) => getTenancyMarker(fn)?.kind === "identity";
