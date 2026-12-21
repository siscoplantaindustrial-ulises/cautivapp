import type { Metadata } from "next";
import { CartaPublica } from "@/components/carta-publica/carta-publica";
import { Grabado } from "@/components/ornamentos/grabado";
import { Portada } from "@/components/portada";
import { currentBar } from "@/lib/brand/current";

const item = () => currentBar().copy.comensal.nav.find((i) => i.href === "/carta")!;

export function generateMetadata(): Metadata {
  return { title: item().label };
}

/** S2/RF1: the public carta, readable without an account. */
export default function CartaPage() {
  const { copy, theme } = currentBar();
  return (
    <div data-ancho className="flex flex-col gap-6">
      <Portada foto={theme.fotos.carta} titulo={item().label} nivel={1}>
        <Grabado variante="rancho" className="absolute inset-x-0 bottom-0 opacity-20" />
      </Portada>
      <CartaPublica
        t={copy.comensal.carta}
        vacio={copy.comensal.vacio.carta}
        tarjeta={{ agotado: copy.comensal.carta.agotado, etiquetas: copy.carta.productos.etiquetas, fotoAlt: copy.carta.foto.alt }}
      />
    </div>
  );
}
