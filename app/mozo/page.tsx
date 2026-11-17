import { Vacio } from "@/components/vacio";
import { currentBar } from "@/lib/brand/current";

export default function MisMesasPage() {
  const { mozo } = currentBar().copy;
  return (
    <>
      <h1 className="cartel text-4xl">{mozo.nav[0].label}</h1>
      <Vacio {...mozo.vacio} />
    </>
  );
}
