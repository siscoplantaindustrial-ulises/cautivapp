import type { Metadata } from "next";
import Link from "next/link";
import { Continuar } from "@/components/acceso/continuar";
import { Logotipo } from "@/components/logotipo";
import { botonSecundario } from "@/components/pagina-aviso";
import { clerkConfigurado } from "@/lib/acceso/clerk";
import { currentBar } from "@/lib/brand/current";

export function generateMetadata(): Metadata {
  return { title: currentBar().copy.acceso.ingresar.titulo };
}

/** Destino de Clerk al ingresar: decide la sección de cada persona (T5). */
export default function ContinuarPage() {
  const { bar, copy } = currentBar();
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 py-12 text-center">
      <Logotipo nombre={bar.nombre} tamano="md" />
      {clerkConfigurado() ? (
        <Continuar
          mensaje={copy.acceso.continuando}
          errorIngreso={copy.acceso.errorIngreso}
          erroresApi={copy.erroresApi}
        />
      ) : (
        <>
          <p role="status" className="text-text-muted">
            {copy.acceso.ingresar.sinConfigurar}
          </p>
          <Link href="/" className={botonSecundario}>
            {copy.errores.volverAlInicio}
          </Link>
        </>
      )}
    </main>
  );
}
