import Link from "next/link";
import { botonPrincipal } from "@/components/pagina-aviso";
import { HoyVianda } from "@/components/viandas/hoy-vianda";
import { Logotipo } from "@/components/logotipo";
import { Grabado } from "@/components/ornamentos/grabado";
import { Portada } from "@/components/portada";
import { currentBar } from "@/lib/brand/current";

/*
 * Sizes grow with the screen height (dvh) between a small-phone minimum and a desktop cap,
 * so Hoy looks the same on every phone: the whole block is centered in the space between
 * the safe area and the bottom bar. The hero lives INSIDE the `hoy` block (never full-bleed
 * outside it) and its height is a dvh clamp, so the block's height is a function of the
 * viewport and the centering contract holds; the CTA moved from below the cards into the hero,
 * which pays for the taller photo.
 */
const texto = "font-serif leading-snug text-text-muted italic text-[clamp(1rem,2.1dvh,1.25rem)]";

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
      className="my-auto flex w-full flex-col gap-[clamp(1rem,2.8dvh,2.25rem)] pt-[env(safe-area-inset-top)]"
    >
      <Portada
        foto={theme.fotos.portada}
        centrado
        className="min-h-[clamp(14rem,38dvh,26rem)]! items-center gap-[clamp(0.5rem,1.6dvh,1.25rem)] pt-[clamp(1rem,3dvh,3rem)]! pb-[clamp(1.25rem,3.4dvh,2.5rem)]! text-center"
      >
        <Grabado variante="llanura" className="absolute inset-x-0 bottom-0 opacity-20" />
        <h1 className="relative [text-shadow:0_1px_14px_rgb(0_0_0/0.5)]">
          <Logotipo nombre={bar.nombre} tamano="hero" />
        </h1>
        <p className="relative font-serif text-[clamp(1.125rem,2.5dvh,1.5rem)] text-text italic [text-shadow:0_1px_10px_rgb(0_0_0/0.5)]">
          {copy.marca.lema}
        </p>
        <Link
          href="/carta"
          className={`${botonPrincipal} relative min-h-[clamp(3rem,6dvh,3.75rem)] px-[clamp(1.5rem,4dvh,2.5rem)] text-[clamp(1rem,2dvh,1.25rem)]`}
        >
          {hoy.verCarta}
          <span aria-hidden="true">→</span>
        </Link>
      </Portada>
      <Seccion id="hoy-vianda" titulo={hoy.vianda.titulo}>
        <HoyVianda vacio={hoy.vianda.vacio} zona={bar.zonaHoraria} />
      </Seccion>
      <Seccion id="hoy-promos" titulo={hoy.promos.titulo}>
        <p className={texto}>{hoy.promos.vacio}</p>
      </Seccion>
    </div>
  );
}
