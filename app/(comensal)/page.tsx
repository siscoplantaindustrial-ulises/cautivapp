import Image from "next/image";
import Link from "next/link";
import { EnlaceOpinion } from "@/components/opiniones/enlace-opinion";
import { botonPrincipal } from "@/components/pagina-aviso";
import { HoyPromos } from "@/components/promos/hoy-promos";
import { HoyVianda } from "@/components/viandas/hoy-vianda";
import { currentBar } from "@/lib/brand/current";

/*
 * The whole block is centered (`my-auto`) in the space between the safe area and the bottom
 * bar. The hero is the bar's logo image at its native aspect ratio (uncropped, no dark
 * overlay, full width of the block) and lives INSIDE the `hoy` block (never full-bleed), so
 * the block's height is a function of the viewport and the centering contract holds. The CTA
 * sits right below the image; spacing still grows with the screen height (dvh clamps).
 */
function Seccion({ id, titulo, children }: { id: string; titulo: string; children: React.ReactNode }) {
  return (
    <section
      aria-labelledby={id}
      className="papel flex flex-col gap-[clamp(0.375rem,1dvh,0.75rem)] px-5 py-[clamp(1rem,2.4dvh,1.75rem)]"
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
  const { bar, copy, theme } = currentBar();
  const { hoy } = copy.comensal;

  return (
    // No header on Hoy: the hero carries the bar name and sits right under the safe area.
    <div
      data-testid="hoy"
      data-ancho
      className="my-auto flex w-full flex-col gap-[clamp(1rem,2.8dvh,2.25rem)] pt-[env(safe-area-inset-top)] lg:grid lg:grid-cols-[1.2fr_1fr] lg:items-center lg:gap-10"
    >
      <h1 className="sr-only">{bar.nombre}</h1>
      {/* On a computer: the hero with its button on the left, today's sections on the right. */}
      <div className="contents lg:flex lg:flex-col lg:gap-8">
        <Image
          src={theme.fotos.portada}
          alt=""
          width={1600}
          height={899}
          priority
          sizes="(min-width: 768px) 42rem, 100vw"
          className="aspect-[1600/899] w-full rounded-2xl shadow-md"
        />
        <Link
          href="/carta"
          className={`${botonPrincipal} min-h-[clamp(3rem,6dvh,3.75rem)] self-center px-[clamp(1.5rem,4dvh,2.5rem)] text-[clamp(1rem,2dvh,1.25rem)]`}
        >
          {hoy.verCarta}
          <span aria-hidden="true">→</span>
        </Link>
      </div>
      <div className="contents lg:flex lg:flex-col lg:gap-6">
        <Seccion id="hoy-vianda" titulo={hoy.vianda.titulo}>
          <HoyVianda vacio={hoy.vianda.vacio} zona={bar.zonaHoraria} />
        </Seccion>
        <Seccion id="hoy-promos" titulo={hoy.promos.titulo}>
          <HoyPromos textos={hoy.promos} />
        </Seccion>
        <EnlaceOpinion texto={copy.opiniones.enlace} />
      </div>
    </div>
  );
}
