"use client";

import { useAuth } from "@clerk/nextjs";
import { ConvexProviderWithAuth, ConvexReactClient } from "convex/react";
import { useCallback, useMemo, type ReactNode } from "react";
import { esperarRed, tokenConPaciencia } from "@/lib/sin-conexion/token";

// Module scope (official Convex + Next pattern): creating the client during
// render would read randomness while prerendering under Cache Components.
// lib/env.ts already guaranteed the URL at boot.
const convex = new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!);

/**
 * `convex/react-clerk` with one difference (modo-offline): when Clerk can not renew the token for lack of network,
 * it waits instead of answering "no token", which Convex takes as signed out until the page is reloaded.
 */
function useAuthDeClerk() {
  const { isLoaded, isSignedIn, getToken, orgId, orgRole, sessionId, sessionClaims } = useAuth();
  const delConvex = sessionClaims?.aud === "convex";
  const fetchAccessToken = useCallback(
    ({ forceRefreshToken }: { forceRefreshToken: boolean }) =>
      tokenConPaciencia(() => getToken({ ...(delConvex ? {} : { template: "convex" }), skipCache: forceRefreshToken }), {
        enLinea: () => navigator.onLine,
        esperar: esperarRed,
      }),
    // A new function makes Convex ask for the token again: only when the session changes, as in `convex/react-clerk`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [orgId, orgRole, sessionId],
  );
  return useMemo(
    () => ({ isLoading: !isLoaded, isAuthenticated: isSignedIn ?? false, fetchAccessToken }),
    [isLoaded, isSignedIn, fetchAccessToken],
  );
}

/** Convex client authenticated with the Clerk session (requires a ClerkProvider above). */
export function ConvexConClerk({ children }: { children: ReactNode }) {
  return (
    <ConvexProviderWithAuth client={convex} useAuth={useAuthDeClerk}>
      {children}
    </ConvexProviderWithAuth>
  );
}

/** Never signed in: no token is ever sent. Module scope keeps the hook result stable. */
const sinSesion = {
  isLoading: false,
  isAuthenticated: false,
  fetchAccessToken: async () => null,
};
const useSinSesion = () => sinSesion;

/**
 * Anonymous Convex client, only for local production builds (CI e2e) where Clerk
 * has no keys and keyless mode does not run. Staging and production always have
 * keys: lib/env.ts refuses to boot without them.
 * It still provides the auth context, so screens calling `useConvexAuth()`
 * (e.g. the take-away checkout) render as signed out instead of crashing.
 */
export function ConvexSinAuth({ children }: { children: ReactNode }) {
  return (
    <ConvexProviderWithAuth client={convex} useAuth={useSinSesion}>
      {children}
    </ConvexProviderWithAuth>
  );
}
