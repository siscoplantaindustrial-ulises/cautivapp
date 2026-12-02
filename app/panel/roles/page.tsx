import type { Metadata } from "next";
import { PantallaRoles } from "@/components/acceso/roles";
import { RequierePermiso } from "@/components/acceso/requiere-permiso";
import { currentBar } from "@/lib/brand/current";

export function generateMetadata(): Metadata {
  return { title: currentBar().copy.roles.titulo };
}

export default function RolesPage() {
  const { copy } = currentBar();
  return (
    <RequierePermiso permiso="users.manage" textos={copy.acceso.sinAcceso}>
      <PantallaRoles textos={copy.roles} copy={copy} />
    </RequierePermiso>
  );
}
