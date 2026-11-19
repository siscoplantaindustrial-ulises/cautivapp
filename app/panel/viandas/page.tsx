import type { Metadata } from "next";
import { RequierePermiso } from "@/components/acceso/requiere-permiso";
import { PantallaViandas } from "@/components/viandas-panel/pantalla-viandas";
import { currentBar } from "@/lib/brand/current";

export const metadata: Metadata = { title: "Viandas" };

export default function ViandasPage() {
  const { bar, copy } = currentBar();
  return (
    <RequierePermiso permiso="orders.read" textos={copy.acceso.sinAcceso}>
      <PantallaViandas zonaHoraria={bar.zonaHoraria} mensajes={copy.erroresApi} />
    </RequierePermiso>
  );
}
