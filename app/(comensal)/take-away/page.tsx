import type { Metadata } from "next";
import { CartaTakeAway } from "@/components/takeaway/carta-takeaway";
import { currentBar } from "@/lib/brand/current";
import { RUTA_TAKEAWAY } from "@/lib/takeaway/rutas";

const item = () => currentBar().copy.comensal.nav.find((i) => i.href === RUTA_TAKEAWAY)!;

export function generateMetadata(): Metadata {
  return { title: item().label };
}

/** S2 S15: the take away tab: the carta with add to cart. The QR carta stays read-only. */
export default function TakeAwayPage() {
  const { copy } = currentBar();
  return (
    <>
      <header className="flex flex-col gap-2">
        <h1 className="cartel text-5xl">{item().label}</h1>
        <p className="text-text-muted">Pedí para retirar en el local. Si estás sentado en el bar, pedile al mozo.</p>
      </header>
      <CartaTakeAway
        t={copy.comensal.carta}
        vacio={copy.comensal.vacio.carta}
        tarjeta={{ agotado: copy.comensal.carta.agotado, etiquetas: copy.carta.productos.etiquetas, fotoAlt: copy.carta.foto.alt }}
      />
    </>
  );
}
