import type { Metadata } from "next";
import { Checkout } from "@/components/takeaway/checkout";
import { currentBar } from "@/lib/brand/current";
import { RUTA_TAKEAWAY } from "@/lib/takeaway/rutas";

export function generateMetadata(): Metadata {
  const label = currentBar().copy.comensal.nav.find((i) => i.href === RUTA_TAKEAWAY)!.label;
  return { title: `${label} · Tu pedido` };
}

/** S2 S3 S4 S5: cart and take away checkout (pay at pickup). */
export default function CarritoPage() {
  return <Checkout zona={currentBar().bar.zonaHoraria} />;
}
