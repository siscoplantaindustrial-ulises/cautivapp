import type { Metadata } from "next";
import { RequierePermiso } from "@/components/acceso/requiere-permiso";
import { PantallaAtajos } from "@/components/venta-rapida/pantalla-atajos";
import { currentBar } from "@/lib/brand/current";

export const metadata: Metadata = { title: "Atajos de venta rápida" };

export default function AtajosVentaRapidaPage() {
  const { copy } = currentBar();
  return (
    <RequierePermiso permiso="quickSales.manage" textos={copy.acceso.sinAcceso}>
      <PantallaAtajos mensajes={copy.erroresApi} />
    </RequierePermiso>
  );
}
