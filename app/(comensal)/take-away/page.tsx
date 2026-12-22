import type { Metadata } from "next";
import { Grabado } from "@/components/ornamentos/grabado";
import { Portada } from "@/components/portada";
import { CartaTakeAway } from "@/components/takeaway/carta-takeaway";
import { currentBar } from "@/lib/brand/current";
import { RUTA_TAKEAWAY } from "@/lib/takeaway/rutas";

const item = () => currentBar().copy.comensal.nav.find((i) => i.href === RUTA_TAKEAWAY)!;

export function generateMetadata(): Metadata {
  return { title: item().label };
}

/** S2 S15: the take away tab: the carta with add to cart. The QR carta stays read-only. */
export default function TakeAwayPage() {
  const { copy, theme } = currentBar();
  return (
    <div data-ancho className="flex flex-col gap-6">
      <Portada
        foto={theme.fotos.takeAway}
        titulo={item().label}
        subtitulo="Pedí para retirar en el local. Si estás sentado en el bar, pedile al mozo."
        nivel={1}
      >
        <Grabado variante="llanura" className="absolute inset-x-0 bottom-0 opacity-20" />
      </Portada>
      <CartaTakeAway
        t={copy.comensal.carta}
        vacio={copy.comensal.vacio.carta}
        tarjeta={{ agotado: copy.comensal.carta.agotado, etiquetas: copy.carta.productos.etiquetas, fotoAlt: copy.carta.foto.alt }}
      />
    </div>
  );
}
