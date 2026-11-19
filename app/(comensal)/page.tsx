import Link from "next/link";
import { Guarda } from "@/components/guarda";
import { HoyVianda } from "@/components/viandas/hoy-vianda";
import { Logotipo } from "@/components/logotipo";
import { currentBar } from "@/lib/brand/current";

/*
 * Sizes grow with the screen height (dvh) between a small-phone minimum and a desktop cap,
 * so Hoy looks the same on every phone: the whole block is centered in the space between
 * the safe area and the bottom bar.
 */
const texto = "font-serif leading-snug text-text-muted italic text-[clamp(1rem,2.1dvh,1.25rem)]";

function Seccion({ id, titulo, children }: { id: string; titulo: string; children: React.ReactNode }) {
  return (
    <section
      aria-labelledby={id}
      className="filete flex flex-col gap-[clamp(0.375rem,1dvh,0.75rem)] px-5 py-[clamp(1rem,2.4dvh,1.75rem)]"
    >
      <h2 id={id} className="cartel text-[clamp(1.25rem,2.9dvh,1.875rem)]">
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
    // No header on Hoy: the hero carries the bar name and sits right under the safe area.
    <div
      data-testid="hoy"
      className="my-auto flex w-full flex-col gap-[clamp(1.25rem,3.6dvh,2.75rem)] pt-[env(safe-area-inset-top)]"
    >
      <section className="flex flex-col items-center gap-[clamp(0.75rem,2dvh,1.5rem)] text-center">
        <h1>
          <Logotipo nombre={bar.nombre} tamano="hero" />
        </h1>
        <p className="font-serif text-[clamp(1.125rem,2.5dvh,1.5rem)] text-text-muted italic">{copy.marca.lema}</p>
        <Guarda />
      </section>
      <Seccion id="hoy-vianda" titulo={hoy.vianda.titulo}>
        <HoyVianda vacio={hoy.vianda.vacio} zona={bar.zonaHoraria} />
      </Seccion>
      <Seccion id="hoy-promos" titulo={hoy.promos.titulo}>
        <p className={texto}>{hoy.promos.vacio}</p>
      </Seccion>
      <Link
        href="/carta"
        className="flex min-h-[clamp(3rem,6dvh,3.75rem)] items-center justify-center self-center rounded-md bg-primary px-[clamp(1.5rem,4dvh,2.5rem)] text-[clamp(1rem,2dvh,1.25rem)] font-semibold text-on-primary"
      >
        {hoy.verCarta}
      </Link>
    </div>
  );
}
