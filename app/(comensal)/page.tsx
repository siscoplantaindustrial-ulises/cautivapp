import { Guarda } from "@/components/guarda";
import { Logotipo } from "@/components/logotipo";
import { Vacio } from "@/components/vacio";
import { currentBar } from "@/lib/brand/current";

export default function HoyPage() {
  const { bar, copy } = currentBar();

  return (
    <>
      <section className="flex flex-col items-center gap-4 pt-6 pb-2 text-center">
        <h1>
          <Logotipo nombre={bar.nombre} tamano="xl" />
        </h1>
        <p className="font-serif text-xl text-text-muted italic">{copy.marca.lema}</p>
        <Guarda className="mt-2" />
      </section>
      <Vacio {...copy.comensal.vacio.hoy} />
    </>
  );
}
