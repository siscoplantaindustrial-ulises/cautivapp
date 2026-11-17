import type { Metadata } from "next";
import { RequierePermiso } from "@/components/acceso/requiere-permiso";
import { PantallaUsuarios } from "@/components/acceso/usuarios";
import { currentBar } from "@/lib/brand/current";

export function generateMetadata(): Metadata {
  return { title: currentBar().copy.usuarios.titulo };
}

export default function UsuariosPage() {
  const { copy } = currentBar();
  return (
    <RequierePermiso permiso="users.manage" textos={copy.acceso.sinAcceso}>
      <PantallaUsuarios textos={copy.usuarios} copy={copy} />
    </RequierePermiso>
  );
}
