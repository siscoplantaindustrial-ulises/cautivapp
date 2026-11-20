import { PreferenciasAvisos } from "@/components/avisos/preferencias-avisos";
import { PantallaCocina } from "@/components/cocina/pantalla-cocina";
import { currentBar } from "@/lib/brand/current";

export default function CocinaPage() {
  const { copy, theme } = currentBar();
  const { fotos } = theme;
  return (
    <>
      <PantallaCocina textos={copy.cocina} copy={copy} foto={fotos.parrilla} />
      <PreferenciasAvisos copy={copy.avisos} erroresApi={copy.erroresApi} />
    </>
  );
}
