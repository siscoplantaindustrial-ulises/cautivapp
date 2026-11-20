import { PreferenciasAvisos } from "@/components/avisos/preferencias-avisos";
import { ListosParaEntregar } from "@/components/listos/listos-para-entregar";
import { Vacio } from "@/components/vacio";
import { currentBar } from "@/lib/brand/current";

export default function PanelHoyPage() {
  const { bar, copy } = currentBar();
  const { panel } = copy;
  return (
    <>
      <h1 className="text-3xl font-bold">{panel.nav[0].label}</h1>
      <ListosParaEntregar copy={copy} zonaHoraria={bar.zonaHoraria} />
      <PreferenciasAvisos compacto copy={copy.avisos} erroresApi={copy.erroresApi} />
      <Vacio {...panel.vacio} />
    </>
  );
}
