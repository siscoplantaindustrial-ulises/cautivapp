import Link from "next/link";
import type { textosVentaRapida } from "@/bars/la-cautiva/textos-venta-rapida";

const base = "inline-flex min-h-11 items-center rounded-xl border px-4 font-semibold transition-colors motion-reduce:transition-none";

/** S5 S12: Vender / Historial / Atajos, visibles con la venta abierta y sin ella. */
export function PestanasVentaRapida({ activa, t }: { activa: "vender" | "historial" | "atajos"; t: Pick<typeof textosVentaRapida, "pestanas"> }) {
  const p = t.pestanas;
  const item = (clave: "vender" | "historial" | "atajos", href: string, etiqueta: string) => (
    <Link
      href={href}
      aria-current={activa === clave ? "page" : undefined}
      className={`${base} ${activa === clave ? "border-on-seleccion bg-seleccion text-on-seleccion" : "border-rule bg-surface hover:border-ornament"}`}
    >
      {etiqueta}
    </Link>
  );
  return (
    <nav aria-label={p.etiqueta} className="flex gap-2 print:hidden">
      {item("vender", "/panel/venta-rapida", p.vender)}
      {item("historial", "/panel/venta-rapida/historial", p.historial)}
      {item("atajos", "/panel/venta-rapida/atajos", p.atajos)}
    </nav>
  );
}
