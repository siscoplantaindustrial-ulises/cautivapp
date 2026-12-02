import "server-only";
import { findBar, type Bar } from "@/bars";

/**
 * The establishment selected by `BAR_ID`. Server-only: client components
 * receive the pieces they need as props, never the whole registry.
 * next.config.ts already refused to boot with an unknown BAR_ID.
 */
export function currentBar(): Bar {
  const found = findBar(process.env.BAR_ID);
  if (!found) throw new Error("BAR_ID inválido: revisá la configuración del entorno.");
  return found;
}
