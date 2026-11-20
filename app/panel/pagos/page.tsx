import type { Metadata } from "next";
import { RequierePermiso } from "@/components/acceso/requiere-permiso";
import { PantallaPagos } from "@/components/pagos-panel/pantalla-pagos";
import { currentBar } from "@/lib/brand/current";

export const metadata: Metadata = { title: "Pagos" };

export default function PagosPage() {
  const { bar, copy } = currentBar();
  return (
    <RequierePermiso permiso="payments.refund" textos={copy.acceso.sinAcceso}>
      <PantallaPagos zonaHoraria={bar.zonaHoraria} mensajes={copy.erroresApi} />
    </RequierePermiso>
  );
}
