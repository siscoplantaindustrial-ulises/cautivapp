import Link from "next/link";
import { Logotipo } from "@/components/logotipo";
import { Navegacion } from "@/components/nav/navegacion";
import { SinEncabezadoEnHoy } from "@/components/nav/sin-encabezado-en-hoy";
import { currentBar } from "@/lib/brand/current";

/**
 * Diner entry: small centered logotype (not on Hoy) and a bottom bar on the phone; on a computer (`lg`) the sections
 * move to a header on top. Reading screens keep a comfortable width and the ones marked `data-ancho` (Hoy, cartas,
 * viandas) use the wide one.
 */
export default function ComensalLayout({ children }: LayoutProps<"/">) {
  const { bar, copy } = currentBar();

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-center gap-3 px-4 lg:max-w-6xl lg:justify-between lg:border-b lg:border-ornament/50 lg:py-3">
        <SinEncabezadoEnHoy>
          <Link
            href="/"
            aria-label={bar.nombre}
            className="mt-[max(env(safe-area-inset-top),0.75rem)] mb-2 inline-flex min-h-11 items-center leading-none text-text lg:my-0"
          >
            <Logotipo nombre={bar.nombre} tamano="sm" />
          </Link>
        </SinEncabezadoEnHoy>
        <div className="hidden lg:mx-auto lg:block lg:not-first:mr-0">
          <Navegacion items={copy.comensal.nav} variante="superior" etiqueta={bar.nombre} />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 pt-4 pb-28 lg:max-w-4xl lg:pt-8 lg:pb-16 lg:has-[[data-ancho]]:max-w-6xl">{children}</main>

      {/* Cream paper bar: hairline on top, soft upward shadow, rounded top corners that follow the content width. */}
      <div className="papel sin-tarjeta fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-3xl rounded-b-none rounded-t-3xl border-x-0 border-b-0 pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_18px_-8px_rgb(0_0_0/0.28)] sm:border-x lg:hidden">
        <Navegacion items={copy.comensal.nav} variante="inferior" etiqueta={bar.nombre} />
      </div>
    </div>
  );
}
