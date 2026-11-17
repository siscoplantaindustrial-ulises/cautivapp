import { ClerkProvider } from "@clerk/nextjs";
import { esES } from "@clerk/localizations";
import type { ReactNode } from "react";
import { apariencia } from "@/components/acceso/apariencia";
import { clerkConfigurado, RUTA_CONTINUAR, RUTA_INGRESO } from "@/lib/acceso/clerk";
import { ConvexConClerk, ConvexSinAuth } from "./convex";

/**
 * Clerk + Convex (ADR-002, ADR-005). Clerk runs when it has a publishable key,
 * or in `next dev` where it falls back to keyless mode.
 */
export function Providers({ children }: { children: ReactNode }) {
  if (!clerkConfigurado()) return <ConvexSinAuth>{children}</ConvexSinAuth>;
  return (
    <ClerkProvider
      signInUrl={RUTA_INGRESO}
      signInForceRedirectUrl={RUTA_CONTINUAR}
      localization={esES}
      appearance={apariencia}
    >
      <ConvexConClerk>{children}</ConvexConClerk>
    </ClerkProvider>
  );
}
