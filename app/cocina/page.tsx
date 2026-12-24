import { AvisoImpresora } from "@/components/cocina/aviso-impresora";
import { PantallaCocina } from "@/components/cocina/pantalla-cocina";
import { Novedades } from "@/components/novedades/novedades";
import { currentBar } from "@/lib/brand/current";

/** The kitchen always runs on a PC, so it has no push preferences (owner, panel-mobile-y-pagos L4). */
export default function CocinaPage() {
  const { copy, theme } = currentBar();
  const { fotos } = theme;
  return (
    <>
      <Novedades pantalla="cocina" />
      <AvisoImpresora mensajes={copy.erroresApi} />
      <PantallaCocina textos={copy.cocina} copy={copy} foto={fotos.parrilla} />
    </>
  );
}
