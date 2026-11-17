import { SignIn } from "@clerk/nextjs";
import type { Metadata } from "next";
import { Guarda } from "@/components/guarda";
import { Logotipo } from "@/components/logotipo";
import { botonSecundario } from "@/components/pagina-aviso";
import { currentBar } from "@/lib/brand/current";
import { clerkConfigurado, RUTA_CONTINUAR, RUTA_INGRESO } from "@/lib/acceso/clerk";
import Link from "next/link";
import { Suspense } from "react";

export function generateMetadata(): Metadata {
  return { title: currentBar().copy.acceso.ingresar.titulo };
}

/** Ingreso con Clerk: Google o código por email (se habilitan en el panel de Clerk, no en el código). */
export default function IngresarPage() {
  const { bar, copy } = currentBar();
  const { ingresar } = copy.acceso;

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 py-12 text-center">
      <Logotipo nombre={bar.nombre} tamano="md" />
      <Guarda className="max-w-xs" />
      <h1 className="cartel max-w-lg text-4xl text-primary">{ingresar.titulo}</h1>
      <p className="max-w-md font-serif text-xl text-text-muted italic">{ingresar.texto}</p>
      {clerkConfigurado() ? (
        <Suspense>
          <SignIn
            routing="path"
            path={RUTA_INGRESO}
            forceRedirectUrl={RUTA_CONTINUAR}
            withSignUp={false}
          />
        </Suspense>
      ) : (
        <>
          <p role="status" className="text-text-muted">
            {ingresar.sinConfigurar}
          </p>
          <Link href="/" className={botonSecundario}>
            {copy.errores.volverAlInicio}
          </Link>
        </>
      )}
    </main>
  );
}
