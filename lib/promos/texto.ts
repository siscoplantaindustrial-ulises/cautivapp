import type { TextosHoyPromos } from "@/bars/types";
import { formatearPesos } from "@/lib/carta/dinero";

/** What the public query `promosPublicas:vigentes` returns for each promo (S12). */
export type PromoPublica = {
  nombre: string;
  tipo: "porcentaje" | "monto" | "dosPorUno" | "libre";
  valor: number;
  alcance: "producto" | "categoria" | "cuenta";
  aplicaA: string[];
  horaDesde: string;
  horaHasta: string;
};

/** "20 % off", "$ 500 off" (valor in cents), "2x1" or, for a libre, "$ 15.000 por persona". */
export function beneficioTexto(p: Pick<PromoPublica, "tipo" | "valor">, t: TextosHoyPromos): string {
  if (p.tipo === "dosPorUno") return t.dosPorUno;
  if (p.tipo === "libre") return t.libre.replace("{monto}", formatearPesos(p.valor));
  if (p.tipo === "porcentaje") return t.porcentaje.replace("{valor}", String(p.valor));
  return t.monto.replace("{monto}", formatearPesos(p.valor));
}

/** Product or category names ("A, B y C"), or "toda la cuenta". */
export function aplicaTexto(p: Pick<PromoPublica, "alcance" | "aplicaA">, t: TextosHoyPromos): string {
  if (p.alcance === "cuenta" || p.aplicaA.length === 0) return t.cuenta;
  if (p.aplicaA.length === 1) return p.aplicaA[0]!;
  return `${p.aplicaA.slice(0, -1).join(", ")} y ${p.aplicaA[p.aplicaA.length - 1]}`;
}

const hora = (hhmm: string) => (hhmm.endsWith(":00") ? String(Number(hhmm.slice(0, 2))) : `${Number(hhmm.slice(0, 2))}:${hhmm.slice(3)}`);

/** "de 20 a 23 h" ("de 20:30 a 23 h" when there are minutes). */
export function ventanaTexto(p: Pick<PromoPublica, "horaDesde" | "horaHasta">, t: TextosHoyPromos): string {
  return t.ventana.replace("{desde}", hora(p.horaDesde)).replace("{hasta}", hora(p.horaHasta));
}
