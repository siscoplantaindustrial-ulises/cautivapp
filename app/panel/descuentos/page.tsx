import type { Metadata } from "next";
import { PantallaDescuentos } from "@/components/panel-descuentos/pantalla-descuentos";
import { currentBar } from "@/lib/brand/current";

export const metadata: Metadata = { title: "Descuentos" };

/** Aprobaciones (`discounts.approve`) y límites por rol (`settings.manage`): la pantalla muestra cada parte según el permiso. */
export default function DescuentosPage() {
  const { bar, copy } = currentBar();
  return <PantallaDescuentos zonaHoraria={bar.zonaHoraria} mensajes={copy.erroresApi} sinAcceso={copy.acceso.sinAcceso} />;
}
