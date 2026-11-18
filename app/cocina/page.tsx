import { PreferenciasAvisos } from "@/components/avisos/preferencias-avisos";
import { PantallaCocina } from "@/components/cocina/pantalla-cocina";
import { currentBar } from "@/lib/brand/current";

export default function CocinaPage() {
  const copy = currentBar().copy;
  return (
    <>
      <PantallaCocina textos={copy.cocina} copy={copy} />
      <PreferenciasAvisos copy={copy.avisos} erroresApi={copy.erroresApi} />
    </>
  );
}
