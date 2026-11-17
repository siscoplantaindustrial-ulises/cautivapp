import type { ComponentProps } from "react";
import type { ClerkProvider } from "@clerk/nextjs";

type Apariencia = NonNullable<ComponentProps<typeof ClerkProvider>["appearance"]>;

/**
 * Clerk con las variables CSS de la marca (lib/brand/css.ts): ningún color
 * escrito acá, así el ingreso cambia de clima y de bar junto con el resto.
 */
export const apariencia: Apariencia = {
  variables: {
    colorPrimary: "var(--c-primary)",
    colorBackground: "var(--c-surface)",
    colorForeground: "var(--c-text)",
    colorMutedForeground: "var(--c-text-muted)",
    colorInput: "var(--c-bg)",
    colorInputForeground: "var(--c-text)",
    colorNeutral: "var(--c-text)",
    colorDanger: "var(--c-danger)",
    colorSuccess: "var(--c-success)",
    colorPrimaryForeground: "var(--c-on-primary)",
    fontFamily: "var(--font-archivo), ui-sans-serif, system-ui, sans-serif",
    fontSize: "1rem",
    borderRadius: "0.375rem",
  },
  elements: {
    cardBox: "shadow-none border border-rule",
    formButtonPrimary: "min-h-12 font-bold",
    socialButtonsBlockButton: "min-h-12",
    formFieldInput: "min-h-12",
    footer: "hidden",
  },
};
