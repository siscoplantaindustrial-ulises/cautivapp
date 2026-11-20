import type { Metadata } from "next";
import { PantallaVacia } from "@/components/pantalla-vacia";
import { currentBar } from "@/lib/brand/current";

const item = () => currentBar().copy.comensal.nav.find((i) => i.href === "/mesa")!;

export function generateMetadata(): Metadata {
  return { title: item().label };
}

export default function MesaPage() {
  const { copy, theme } = currentBar();
  return <PantallaVacia titulo={item().label} vacio={copy.comensal.vacio.mesa} foto={theme.fotos.bodegon} />;
}
