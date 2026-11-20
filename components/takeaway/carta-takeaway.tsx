"use client";

import type { TextosCartaPublica } from "@/bars/types";
import { CartaPublica } from "@/components/carta-publica/carta-publica";
import type { TextosTarjeta } from "@/components/carta-publica/tarjeta-producto";
import { RUTA_TAKEAWAY } from "@/lib/takeaway/rutas";
import { BotonPedido } from "./boton-pedido";

/** S2 S15: the carta of the take away tab: same read components, plus the cart shortcut. */
export function CartaTakeAway({
  t,
  tarjeta,
  vacio,
}: {
  t: TextosCartaPublica;
  tarjeta: TextosTarjeta;
  vacio: { titulo: string; texto: string };
}) {
  return <CartaPublica t={t} tarjeta={tarjeta} vacio={vacio} base={RUTA_TAKEAWAY} conAgregar pie={<BotonPedido />} />;
}
