import { query } from "./_generated/server";

/**
 * Liveness probe of the backend. Needs no user on purpose: it is the only
 * function allowed outside the access wrappers (ADR-007, E7).
 */
export const ping = query({
  args: {},
  handler: async () => "pong" as const,
});
