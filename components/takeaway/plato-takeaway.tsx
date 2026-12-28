"use client";

import type { TextosCartaPublica } from "@/bars/types";
import { PlatoPublico } from "@/components/carta-publica/plato-publico";
import type { TextosTarjeta } from "@/components/carta-publica/tarjeta-producto";
import { RUTA_TAKEAWAY } from "@/lib/takeaway/rutas";
import { AgregarAlCarrito } from "./agregar-al-carrito";

/** S2 S15: one plato of the take away tab, with variants (read component) and add to cart. */
export function PlatoTakeAway({
  productId,
  t,
  tarjeta,
}: {
  productId: string;
  t: TextosCartaPublica;
  tarjeta: TextosTarjeta;
}) {
  return (
    <PlatoPublico
      productId={productId}
      t={t}
      tarjeta={tarjeta}
      volverA={RUTA_TAKEAWAY}
      accion={({ plato, elegidas, precioUnitario }) => (
        <AgregarAlCarrito
          productId={plato._id}
          nombre={plato.nombre}
          opciones={elegidas}
          variantes={plato.grupos.flatMap((g) =>
            g.opciones.filter((o) => elegidas.includes(o._id)).map((o) => `${g.nombre}: ${o.nombre}`),
          )}
          precioUnitario={precioUnitario}
          mediaPorcion={plato.mediaPorcion === true}
        />
      )}
    />
  );
}
