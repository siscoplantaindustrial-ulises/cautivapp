import Link from "next/link";
import { botonPrincipal, PaginaAviso } from "@/components/pagina-aviso";
import { currentBar } from "@/lib/brand/current";

export default function NotFound() {
  const { bar, copy } = currentBar();
  return (
    <PaginaAviso nombre={bar.nombre} titulo={copy.errores.noEncontradoTitulo} texto={copy.errores.noEncontradoTexto}>
      <Link href="/" className={botonPrincipal}>
        {copy.errores.volverAlInicio}
      </Link>
    </PaginaAviso>
  );
}
