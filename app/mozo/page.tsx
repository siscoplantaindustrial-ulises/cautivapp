import { PantallaMozoMesas } from "@/components/mozo-mesas/pantalla-mozo-mesas";
import { ListosParaEntregar } from "@/components/listos/listos-para-entregar";
import { currentBar } from "@/lib/brand/current";

export default function MisMesasPage() {
  const { bar, copy } = currentBar();
  return (
    <>
      <h1 className="cartel text-5xl">{copy.mozo.nav[0].label}</h1>
      <ListosParaEntregar copy={copy} zonaHoraria={bar.zonaHoraria} />
      <PantallaMozoMesas copy={copy} />
    </>
  );
}
