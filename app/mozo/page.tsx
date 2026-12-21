import { VistasMozo } from "@/components/mozo-mesas/vistas-mozo";
import { currentBar } from "@/lib/brand/current";

export default function MisMesasPage() {
  const { bar, copy } = currentBar();
  return <VistasMozo copy={copy} zonaHoraria={bar.zonaHoraria} />;
}
