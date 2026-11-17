import type { Metadata } from "next";
import { PantallaAuditoria } from "@/components/auditoria/auditoria";
import { RequierePermiso } from "@/components/acceso/requiere-permiso";
import { currentBar } from "@/lib/brand/current";

export function generateMetadata(): Metadata {
  return { title: currentBar().copy.auditoria.titulo };
}

export default function AuditoriaPage() {
  const { bar, copy } = currentBar();
  return (
    <RequierePermiso permiso="audit.read" textos={copy.acceso.sinAcceso}>
      <PantallaAuditoria
        textos={copy.auditoria}
        estados={copy.usuarios.estados}
        permisos={copy.permisos.etiquetas}
        zonaHoraria={bar.zonaHoraria}
      />
    </RequierePermiso>
  );
}
