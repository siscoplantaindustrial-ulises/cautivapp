import type { Metadata } from "next";
import { PantallaVacia } from "@/components/pantalla-vacia";
import { currentBar } from "@/lib/brand/current";

const item = () => currentBar().copy.comensal.nav.find((i) => i.href === "/cuenta")!;

export function generateMetadata(): Metadata {
  return { title: item().label };
}

export default function CuentaPage() {
  return <PantallaVacia titulo={item().label} vacio={currentBar().copy.comensal.vacio.cuenta} />;
}
