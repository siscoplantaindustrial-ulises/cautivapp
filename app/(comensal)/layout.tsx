import Link from "next/link";
import { Logotipo } from "@/components/logotipo";
import { Navegacion } from "@/components/nav/navegacion";
import { SinEncabezadoEnHoy } from "@/components/nav/sin-encabezado-en-hoy";
import { currentBar } from "@/lib/brand/current";

/** Diner entry: paper backdrop, small centered logotype (not on Hoy), cream paper bottom bar. */
export default function ComensalLayout({ children }: LayoutProps<"/">) {
  const { bar, copy } = currentBar();

  return (
    <div className="flex min-h-dvh flex-col">
      <SinEncabezadoEnHoy>
        <header className="mx-auto flex w-full max-w-3xl items-center justify-center gap-3 px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-2">
          <Link href="/" aria-label={bar.nombre} className="inline-flex min-h-11 items-center leading-none text-text">
            <Logotipo nombre={bar.nombre} tamano="sm" />
          </Link>
        </header>
      </SinEncabezadoEnHoy>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 pt-4 pb-28">{children}</main>

      {/* Cream paper bar: hairline on top, soft upward shadow, rounded top corners that follow the content width. */}
      <div className="papel sin-tarjeta fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-3xl rounded-b-none rounded-t-3xl border-x-0 border-b-0 pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_18px_-8px_rgb(0_0_0/0.28)] sm:border-x">
        <Navegacion items={copy.comensal.nav} variante="inferior" etiqueta={bar.nombre} />
      </div>
    </div>
  );
}
