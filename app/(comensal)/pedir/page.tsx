import type { Metadata } from "next";
import { PantallaVacia } from "@/components/pantalla-vacia";
import { currentBar } from "@/lib/brand/current";

const item = () => currentBar().copy.comensal.nav.find((i) => i.href === "/pedir")!;

export function generateMetadata(): Metadata {
  return { title: item().label };
}

export default function PedirPage() {
  return <PantallaVacia titulo={item().label} vacio={currentBar().copy.comensal.vacio.pedir} />;
}
