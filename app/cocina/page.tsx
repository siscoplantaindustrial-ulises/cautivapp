import { PantallaCocina } from "@/components/cocina/pantalla-cocina";
import { currentBar } from "@/lib/brand/current";

/** The kitchen always runs on a PC, so it has no push preferences (owner, panel-mobile-y-pagos L4). */
export default function CocinaPage() {
  const { copy, theme } = currentBar();
  const { fotos } = theme;
  return <PantallaCocina textos={copy.cocina} copy={copy} foto={fotos.parrilla} />;
}
