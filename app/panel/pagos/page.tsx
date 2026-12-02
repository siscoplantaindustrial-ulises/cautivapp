import type { Metadata } from "next";
import { RequierePermiso } from "@/components/acceso/requiere-permiso";
import { PantallaPagos } from "@/components/pagos-panel/pantalla-pagos";
import { currentBar } from "@/lib/brand/current";
import { configRecibo } from "@/lib/recibos/config";

export const metadata: Metadata = { title: "Pagos" };

export default function PagosPage() {
  const actual = currentBar();
  const { bar, copy } = actual;
  return (
    <RequierePermiso permiso="payments.refund" textos={copy.acceso.sinAcceso}>
      <PantallaPagos zonaHoraria={bar.zonaHoraria} mensajes={copy.erroresApi} recibo={configRecibo(actual)} />
    </RequierePermiso>
  );
}
