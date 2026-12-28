import type { Metadata } from "next";
import { RequierePermiso } from "@/components/acceso/requiere-permiso";
import { PantallaOpiniones } from "@/components/opiniones/pantalla-opiniones";
import { currentBar } from "@/lib/brand/current";

export function generateMetadata(): Metadata {
  return { title: currentBar().copy.opiniones.titulo };
}

export default function OpinionesPanelPage() {
  const { copy } = currentBar();
  return (
    <RequierePermiso permiso="reports.read" textos={copy.acceso.sinAcceso}>
      <PantallaOpiniones t={copy.opiniones} />
    </RequierePermiso>
  );
}
