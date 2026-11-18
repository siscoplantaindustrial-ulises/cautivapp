import type { Metadata } from "next";
import { CartaPublica } from "@/components/carta-publica/carta-publica";
import { currentBar } from "@/lib/brand/current";

const item = () => currentBar().copy.comensal.nav.find((i) => i.href === "/carta")!;

export function generateMetadata(): Metadata {
  return { title: item().label };
}

/** S2/RF1: the public carta, readable without an account. */
export default function CartaPage() {
  const { copy } = currentBar();
  return (
    <>
      <h1 className="cartel text-5xl">{item().label}</h1>
      <CartaPublica
        t={copy.comensal.carta}
        vacio={copy.comensal.vacio.carta}
        tarjeta={{ agotado: copy.comensal.carta.agotado, etiquetas: copy.carta.productos.etiquetas, fotoAlt: copy.carta.foto.alt }}
      />
    </>
  );
}
