import Link from "next/link";
import { Guarda } from "@/components/guarda";
import { Logotipo } from "@/components/logotipo";
import { currentBar } from "@/lib/brand/current";

function Seccion({ id, titulo, children }: { id: string; titulo: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="filete flex flex-col gap-2 px-5 py-5">
      <h2 id={id} className="cartel text-3xl">
        {titulo}
      </h2>
      {children}
    </section>
  );
}

/**
 * S4: Hoy — vianda del día, promos vigentes and the próximo show. Those come from later
 * features (viandas, promos, shows): until then the first two show their empty state and
 * the show section is left out, since it only appears once a show is loaded.
 */
export default function HoyPage() {
  const { bar, copy } = currentBar();
  const { hoy } = copy.comensal;

  return (
    <>
      <section className="flex flex-col items-center gap-4 pt-6 pb-2 text-center">
        <h1>
          <Logotipo nombre={bar.nombre} tamano="xl" />
        </h1>
        <p className="font-serif text-xl text-text-muted italic">{copy.marca.lema}</p>
        <Guarda className="mt-2" />
      </section>
      <Seccion id="hoy-vianda" titulo={hoy.vianda.titulo}>
        <p className="font-serif text-lg text-text-muted italic">{hoy.vianda.vacio}</p>
      </Seccion>
      <Seccion id="hoy-promos" titulo={hoy.promos.titulo}>
        <p className="font-serif text-lg text-text-muted italic">{hoy.promos.vacio}</p>
      </Seccion>
      <Link
        href="/carta"
        className="flex min-h-12 items-center justify-center self-center rounded-md bg-primary px-6 font-semibold text-on-primary"
      >
        {hoy.verCarta}
      </Link>
    </>
  );
}
