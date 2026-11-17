import type { AuthConfig } from "convex/server";

// CLERK_JWT_ISSUER_DOMAIN is set in each Convex deployment (`npx convex env set`).
// Without it the push fails on purpose (docs/entornos.md).
export default {
  providers: [
    {
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN!,
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;
