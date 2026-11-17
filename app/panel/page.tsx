import { Vacio } from "@/components/vacio";
import { currentBar } from "@/lib/brand/current";

export default function PanelHoyPage() {
  const { panel } = currentBar().copy;
  return (
    <>
      <h1 className="text-3xl font-bold">{panel.nav[0].label}</h1>
      <Vacio {...panel.vacio} />
    </>
  );
}
