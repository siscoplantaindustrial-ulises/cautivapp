import type { Metadata } from "next";
import { PlatoTakeAway } from "@/components/takeaway/plato-takeaway";
import { currentBar } from "@/lib/brand/current";
import { RUTA_TAKEAWAY } from "@/lib/takeaway/rutas";

/** Any product id is valid in the URL, so there is no static shell (same as the carta plato page). */
export const instant = false;

export function generateMetadata(): Metadata {
  return { title: currentBar().copy.comensal.nav.find((i) => i.href === RUTA_TAKEAWAY)!.label };
}

/** S2 S15: one plato of the take away tab, with variants, notes and add to cart. */
export default async function PlatoTakeAwayPage({ params }: PageProps<"/take-away/[id]">) {
  const { id } = await params;
  const { copy } = currentBar();
  return (
    <PlatoTakeAway
      productId={id}
      t={copy.comensal.carta}
      tarjeta={{ agotado: copy.comensal.carta.agotado, etiquetas: copy.carta.productos.etiquetas, fotoAlt: copy.carta.foto.alt }}
    />
  );
}
