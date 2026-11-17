"use client";

import { useAuth } from "@clerk/nextjs";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import type { ReactNode } from "react";

// Module scope (official Convex + Next pattern): creating the client during
// render would read randomness while prerendering under Cache Components.
// lib/env.ts already guaranteed the URL at boot.
const convex = new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!);

/** Convex client authenticated with the Clerk session (requires a ClerkProvider above). */
export function ConvexConClerk({ children }: { children: ReactNode }) {
  return (
    <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
      {children}
    </ConvexProviderWithClerk>
  );
}

/**
 * Anonymous Convex client, only for local production builds (CI e2e) where Clerk
 * has no keys and keyless mode does not run. Staging and production always have
 * keys: lib/env.ts refuses to boot without them.
 */
export function ConvexSinAuth({ children }: { children: ReactNode }) {
  return <ConvexProvider client={convex}>{children}</ConvexProvider>;
}
