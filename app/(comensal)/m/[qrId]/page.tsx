import type { Metadata } from "next";
import { EntradaMesa } from "@/components/mesa-comensal/entrada-mesa";

/** Any QR id is valid in the URL, so there is no static shell (same as the take-away tracking page). */
export const instant = false;

export function generateMetadata(): Metadata {
  return { title: "Tu mesa", robots: { index: false } };
}

/** S4 S6: public landing of the table QR; no login. */
export default async function MesaQrPage({ params }: PageProps<"/m/[qrId]">) {
  const { qrId } = await params;
  return <EntradaMesa qrId={qrId} />;
}
