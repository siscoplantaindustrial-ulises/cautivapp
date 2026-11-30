import type { BarCopy } from "@/bars";
import { insigniaAcento } from "@/components/acceso/estilos";
import { textoEtiquetaPromo } from "@/lib/promos-panel/etiquetas";

/**
 * promos RF2: la promo aplicada a un ítem, para el personal (mozo y panel). Solo se muestra con `promo`: la cuenta del
 * comensal nunca la trae (S12), y las pantallas del comensal tampoco pasan los textos.
 */
export function EtiquetaPromo({ promo, texto }: { promo?: { nombre: string; descuento: number }; texto?: BarCopy["promosPanel"]["etiqueta"] }) {
  if (promo === undefined || texto === undefined) return null;
  return (
    <span data-testid="etiqueta-promo" className={`${insigniaAcento} w-fit [overflow-wrap:anywhere]`}>
      {textoEtiquetaPromo(texto, promo)}
    </span>
  );
}
