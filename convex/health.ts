import { query } from "./_generated/server";

/**
 * Liveness probe of the backend. Tenant-free on purpose: it is the only
 * function allowed outside the tenant wrappers (ADR-006).
 */
export const ping = query({
  args: {},
  handler: async () => "pong" as const,
});
