import type { textosVentaRapida } from "@/bars/la-cautiva/textos-venta-rapida";
import { PestanasRuta } from "@/components/panel/piezas";

/** S5 S12: Vender / Historial / Atajos, visibles con la venta abierta y sin ella. */
export function PestanasVentaRapida({ activa, t }: { activa: "vender" | "historial" | "atajos"; t: Pick<typeof textosVentaRapida, "pestanas"> }) {
  const p = t.pestanas;
  const item = (clave: "vender" | "historial" | "atajos", href: string, texto: string) => ({ href, texto, activa: activa === clave });
  return (
    <PestanasRuta
      etiqueta={p.etiqueta}
      items={[
        item("vender", "/panel/venta-rapida", p.vender),
        item("historial", "/panel/venta-rapida/historial", p.historial),
        item("atajos", "/panel/venta-rapida/atajos", p.atajos),
      ]}
    />
  );
}
