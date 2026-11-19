import type { Metadata } from "next";
import { RequierePermiso } from "@/components/acceso/requiere-permiso";
import { ConfiguracionTakeAway } from "@/components/pedidos-takeaway/configuracion-takeaway";
import { currentBar } from "@/lib/brand/current";

export const metadata: Metadata = { title: "Configurar take away" };

export default function ConfiguracionTakeAwayPage() {
  const { copy } = currentBar();
  return (
    <RequierePermiso permiso="settings.manage" textos={copy.acceso.sinAcceso}>
      <ConfiguracionTakeAway mensajes={copy.erroresApi} />
    </RequierePermiso>
  );
}
