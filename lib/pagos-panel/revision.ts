import { pistasMotivo, revisionGenerica, textosRevision } from "@/bars/la-cautiva/textos-pagos-revision";
import type { CodigoRevision } from "@/convex/_lib/pagos";

/**
 * panel-mobile-y-pagos S3: the plain title and sentence for a payment's review. The code decides;
 * a row without one (written before codes existed) falls back on its motivo; nothing matches → generic.
 */
export function explicarRevision(r: { motivo: string; codigo?: CodigoRevision | null }): { titulo: string; explicacion: string } {
  if (r.codigo != null && r.codigo in textosRevision) return textosRevision[r.codigo];
  const pista = pistasMotivo.find(([fragmento]) => r.motivo.includes(fragmento));
  return pista === undefined ? revisionGenerica : textosRevision[pista[1]];
}
