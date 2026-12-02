import type { Metadata } from "next";
import { RequierePermiso } from "@/components/acceso/requiere-permiso";
import { PantallaSalon } from "@/components/salon-panel/pantalla-salon";
import { currentBar } from "@/lib/brand/current";

export const metadata: Metadata = { title: "Salón" };

export default function SalonPage() {
  const { copy } = currentBar();
  return (
    <RequierePermiso permiso="tables.open" textos={copy.acceso.sinAcceso}>
      <PantallaSalon mensajes={copy.erroresApi} />
    </RequierePermiso>
  );
}
