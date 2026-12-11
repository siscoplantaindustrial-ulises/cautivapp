import { copy } from "@/bars/la-cautiva/copy";
import { insigniaAcento } from "@/components/acceso/estilos";
import { rellenar } from "@/lib/acceso/personal";
import { formatearPesos } from "@/lib/carta/dinero";

/** promo-libre S2: the "por la libre" mark of an item (comanda, bills, kitchen and bar). `texto` is `copy.libre.porLaLibre`. */
export function EtiquetaLibre({ texto }: { texto: string }) {
  return (
    <span data-testid="etiqueta-libre" className={`${insigniaAcento} w-fit [overflow-wrap:anywhere]`}>
      {texto}
    </span>
  );
}

/**
 * promo-libre in a bill (staff and diner): the libre item itself shows what each person pays; an item loaded "por la libre" shows
 * the mark. Any other item shows nothing.
 */
export function LibreEnCuenta({ libre, precioUnitario }: { libre?: { rol: "cobro" | "porLaLibre" }; precioUnitario?: number }) {
  if (libre === undefined) return null;
  if (libre.rol === "porLaLibre") return <EtiquetaLibre texto={copy.libre.porLaLibre} />;
  if (precioUnitario === undefined) return null;
  return <span className="text-sm font-semibold text-primary">{rellenar(copy.libre.porPersona, { monto: formatearPesos(precioUnitario) })}</span>;
}
