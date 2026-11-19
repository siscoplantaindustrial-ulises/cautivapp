import type { Metadata } from "next";
import { RequierePermiso } from "@/components/acceso/requiere-permiso";
import { PantallaPedidos } from "@/components/pedidos-takeaway/pantalla-pedidos";
import { currentBar } from "@/lib/brand/current";

export const metadata: Metadata = { title: "Pedidos take away" };

export default function PedidosPage() {
  const { bar, copy } = currentBar();
  return (
    <RequierePermiso permiso="orders.read" textos={copy.acceso.sinAcceso}>
      <PantallaPedidos zonaHoraria={bar.zonaHoraria} mensajes={copy.erroresApi} />
    </RequierePermiso>
  );
}
