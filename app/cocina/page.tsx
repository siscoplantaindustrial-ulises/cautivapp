import { Vacio } from "@/components/vacio";
import { currentBar } from "@/lib/brand/current";

export default function CocinaPage() {
  const { cocina } = currentBar().copy;
  return (
    <>
      <h1 className="sr-only">{cocina.titulo}</h1>
      <Vacio {...cocina.vacio} />
    </>
  );
}
