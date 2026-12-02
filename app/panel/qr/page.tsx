import type { Metadata } from "next";
import { RequierePermiso } from "@/components/acceso/requiere-permiso";
import { QrCarta } from "@/components/qr/qr-carta";
import { currentBar } from "@/lib/brand/current";

export function generateMetadata(): Metadata {
  return { title: currentBar().copy.qr.titulo };
}

export default function QrPage() {
  const { bar, copy } = currentBar();
  return (
    <RequierePermiso permiso="products.read" textos={copy.acceso.sinAcceso}>
      <h1 className="cartel text-4xl print:hidden">{copy.qr.titulo}</h1>
      <QrCarta nombre={bar.nombre} textos={copy.qr} />
    </RequierePermiso>
  );
}
