import type { Metadata } from "next";
import { PantallaVacia } from "@/components/pantalla-vacia";
import { currentBar } from "@/lib/brand/current";

const item = () => currentBar().copy.comensal.nav.find((i) => i.href === "/carta")!;

export function generateMetadata(): Metadata {
  return { title: item().label };
}

export default function CartaPage() {
  return <PantallaVacia titulo={item().label} vacio={currentBar().copy.comensal.vacio.carta} />;
}
