import { AterrizajeDelPanel } from "@/components/nav/aterrizaje-panel";
import { currentBar } from "@/lib/brand/current";

/** `/panel` sigue siendo el aterrizaje (lib/acceso/aterrizaje.ts) y redirige a la primera pestaña visible. */
export default function PanelPage() {
  const { panel } = currentBar().copy;
  return <AterrizajeDelPanel nav={panel.nav} vacio={panel.vacio} />;
}
