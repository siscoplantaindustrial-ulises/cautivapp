import type { Metadata } from "next";
import { Seguimiento } from "@/components/takeaway/seguimiento";
import { currentBar } from "@/lib/brand/current";

/** Any token is valid in the URL, so there is no static shell (same as the plato page). */
export const instant = false;

export function generateMetadata(): Metadata {
  return { title: "Tu pedido", robots: { index: false } };
}

/** S6: live tracking page; the token in the link is the only way in. */
export default async function PedidoPage({ params }: PageProps<"/take-away/pedido/[token]">) {
  const { token } = await params;
  return <Seguimiento token={token} zona={currentBar().bar.zonaHoraria} />;
}
