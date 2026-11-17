"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useMarcaCliente } from "@/components/marca-cliente";
import { botonPrincipal, botonSecundario, PaginaAviso } from "@/components/pagina-aviso";

/** Branded error boundary. The error itself is never shown to the user. */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const { nombre, errores } = useMarcaCliente();
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <PaginaAviso nombre={nombre} titulo={errores.errorTitulo} texto={errores.errorTexto}>
      <button type="button" onClick={() => retry()} className={botonPrincipal}>
        {errores.reintentar}
      </button>
      <Link href="/" className={botonSecundario}>
        {errores.volverAlInicio}
      </Link>
    </PaginaAviso>
  );
}
