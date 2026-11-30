import type { Metadata } from "next";
import { MiReserva } from "@/components/reservas/mi-reserva";
import { currentBar } from "@/lib/brand/current";

/** Any token is valid in the URL, so there is no static shell (same as the take away tracking page). */
export const instant = false;

export function generateMetadata(): Metadata {
  return { title: currentBar().copy.reservas.detalle.titulo, robots: { index: false } };
}

/** S4: the reservation of the link; the token is the only way in. */
export default async function ReservaPage({ params, searchParams }: PageProps<"/reserva/[token]">) {
  const { token } = await params;
  const { nueva } = await searchParams;
  return <MiReserva token={token} nueva={nueva === "1"} t={currentBar().copy.reservas} />;
}
