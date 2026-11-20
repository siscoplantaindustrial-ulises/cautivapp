import { ListosParaEntregar } from "@/components/listos/listos-para-entregar";
import { Vacio } from "@/components/vacio";
import { currentBar } from "@/lib/brand/current";

export default function MisMesasPage() {
  const { bar, copy } = currentBar();
  const { mozo } = copy;
  return (
    <>
      <h1 className="cartel text-5xl">{mozo.nav[0].label}</h1>
      <ListosParaEntregar copy={copy} zonaHoraria={bar.zonaHoraria} />
      <Vacio {...mozo.vacio} />
    </>
  );
}
