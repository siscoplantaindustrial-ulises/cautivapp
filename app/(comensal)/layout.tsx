import Link from "next/link";
import { Logotipo } from "@/components/logotipo";
import { Navegacion } from "@/components/nav/navegacion";
import { SinEncabezadoEnHoy } from "@/components/nav/sin-encabezado-en-hoy";
import { currentBar } from "@/lib/brand/current";

/** Diner entry: paper/wood backdrop, header with the logotype, bottom bar. */
export default function ComensalLayout({ children }: LayoutProps<"/">) {
  const { bar, copy } = currentBar();

  return (
    <div className="flex min-h-dvh flex-col">
      <SinEncabezadoEnHoy>
        <header className="mx-auto flex w-full max-w-3xl items-center gap-3 px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-2">
          <Link href="/" aria-label={bar.nombre} className="leading-none">
            <Logotipo nombre={bar.nombre} tamano="sm" />
          </Link>
        </header>
      </SinEncabezadoEnHoy>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 pt-4 pb-28">{children}</main>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-rule bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto max-w-3xl">
          <Navegacion items={copy.comensal.nav} variante="inferior" etiqueta={bar.nombre} />
        </div>
      </div>
    </div>
  );
}
