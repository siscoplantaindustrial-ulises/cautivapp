/**
 * Marks put on registered functions so a test (not human review) can tell which
 * ones went through an access wrapper (ADR-007, E7). The marker is a
 * non-enumerable property next to `isQuery` & co.
 */
export type AccessMarker =
  | { kind: "wrapper"; wrapper: string; permission: string }
  | { kind: "identity" };

const KEY = "__access";

function put<F>(fn: F, marker: AccessMarker): F {
  Object.defineProperty(fn, KEY, { value: marker, enumerable: false, configurable: false });
  return fn;
}

export const markWrapped = <F>(fn: F, wrapper: string, permission: string): F =>
  put(fn, { kind: "wrapper", wrapper, permission });

/**
 * For functions that resolve identity themselves (`ensureUser`, `bootstrapOwner`,
 * the action resolvers). Only valid if listed in the exact list of
 * `convex/_lib/wrapper-coverage.test.ts`.
 */
export const markIdentityLevel = <F>(fn: F): F => put(fn, { kind: "identity" });

export function getAccessMarker(fn: unknown): AccessMarker | undefined {
  if (typeof fn !== "function" && (typeof fn !== "object" || fn === null)) return undefined;
  return (fn as Record<string, AccessMarker | undefined>)[KEY];
}

export const isAccessWrapped = (fn: unknown) => getAccessMarker(fn)?.kind === "wrapper";
export const isIdentityLevel = (fn: unknown) => getAccessMarker(fn)?.kind === "identity";
