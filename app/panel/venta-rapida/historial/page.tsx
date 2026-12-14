import type { Metadata } from "next";
import { RequierePermiso } from "@/components/acceso/requiere-permiso";
import { PantallaHistorial } from "@/components/venta-rapida/pantalla-historial";
import { currentBar } from "@/lib/brand/current";

export const metadata: Metadata = { title: "Historial de venta rápida" };

export default function HistorialVentaRapidaPage() {
  const { bar, copy } = currentBar();
  return (
    <RequierePermiso permiso="quickSales.manage" textos={copy.acceso.sinAcceso}>
      <PantallaHistorial zonaHoraria={bar.zonaHoraria} nombreBar={bar.nombre} />
    </RequierePermiso>
  );
}
