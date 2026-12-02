import type { Metadata } from "next";
import { RequierePermiso } from "@/components/acceso/requiere-permiso";
import { EditorMenu } from "@/components/viandas-panel/editor-menu";
import { currentBar } from "@/lib/brand/current";

export const metadata: Metadata = { title: "Menú de viandas" };

export default function MenuViandasPage() {
  const { bar, copy } = currentBar();
  return (
    <RequierePermiso permiso="products.read" textos={copy.acceso.sinAcceso}>
      <EditorMenu zonaHoraria={bar.zonaHoraria} mensajes={copy.erroresApi} />
    </RequierePermiso>
  );
}
