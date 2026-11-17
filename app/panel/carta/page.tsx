import type { Metadata } from "next";
import { RequierePermiso } from "@/components/acceso/requiere-permiso";
import { PantallaCarta } from "@/components/carta/carta";
import { currentBar } from "@/lib/brand/current";

export function generateMetadata(): Metadata {
  return { title: currentBar().copy.carta.titulo };
}

export default function CartaPage() {
  const { bar, copy } = currentBar();
  return (
    <RequierePermiso permiso="products.read" textos={copy.acceso.sinAcceso}>
      <PantallaCarta copy={copy} zonaHoraria={bar.zonaHoraria} />
    </RequierePermiso>
  );
}
