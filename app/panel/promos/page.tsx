import type { Metadata } from "next";
import { PantallaPromos } from "@/components/promos-panel/pantalla-promos";
import { currentBar } from "@/lib/brand/current";

export const metadata: Metadata = { title: "Promos" };

/** Lista por estado, formulario con vista previa y cambios de estado de las promos (`promos.manage`). */
export default function PromosPage() {
  const { copy } = currentBar();
  return <PantallaPromos textos={copy.promosPanel} mensajes={copy.erroresApi} sinAcceso={copy.acceso.sinAcceso} />;
}
