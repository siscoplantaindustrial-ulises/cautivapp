import type { Metadata } from "next";
import { RequierePermiso } from "@/components/acceso/requiere-permiso";
import { PantallaVentaRapida } from "@/components/venta-rapida/pantalla-venta-rapida";
import { currentBar } from "@/lib/brand/current";

export const metadata: Metadata = { title: "Venta rápida" };

export default function VentaRapidaPage() {
  const { bar, copy } = currentBar();
  return (
    <RequierePermiso permiso="quickSales.manage" textos={copy.acceso.sinAcceso}>
      <PantallaVentaRapida zonaHoraria={bar.zonaHoraria} mensajes={copy.erroresApi} nombreBar={bar.nombre} />
    </RequierePermiso>
  );
}
