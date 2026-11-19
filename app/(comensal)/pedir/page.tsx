import type { Metadata } from "next";
import { Checkout } from "@/components/takeaway/checkout";
import { currentBar } from "@/lib/brand/current";

const item = () => currentBar().copy.comensal.nav.find((i) => i.href === "/pedir")!;

export function generateMetadata(): Metadata {
  return { title: item().label };
}

/** S2 S3 S4 S5: cart and take away checkout (pay at pickup). */
export default function PedirPage() {
  return <Checkout zona={currentBar().bar.zonaHoraria} />;
}
