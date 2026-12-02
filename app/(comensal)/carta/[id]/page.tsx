import type { Metadata } from "next";
import { PlatoPublico } from "@/components/carta-publica/plato-publico";
import { currentBar } from "@/lib/brand/current";

/**
 * Any product id is valid in the URL, so there is no static shell: the diner layout's nav
 * reads the pathname, which only exists at request time. Render this route on request.
 */
export const instant = false;

export function generateMetadata(): Metadata {
  return { title: currentBar().copy.comensal.nav.find((i) => i.href === "/carta")!.label };
}

/** S3: one plato of the public carta, with its variants and server-computed price. */
export default async function PlatoPage({ params }: PageProps<"/carta/[id]">) {
  const { id } = await params;
  const { copy } = currentBar();
  return (
    <PlatoPublico
      productId={id}
      t={copy.comensal.carta}
      tarjeta={{ agotado: copy.comensal.carta.agotado, etiquetas: copy.carta.productos.etiquetas, fotoAlt: copy.carta.foto.alt }}
    />
  );
}
