import type { BarCopy } from "@/bars";
import { etiquetaDias, etiquetaValorPromo, textoLibre, usosTexto } from "@/lib/promos-panel/etiquetas";
import type { PromoFila } from "./pantalla-promos";

type Textos = BarCopy["promosPanel"];

/** Qué hace la promo y cuándo corre, en dos líneas cortas. Los usos solo si hay un tope que la pueda frenar. */
export function ResumenPromo({ id, p, t }: { id?: string; p: PromoFila; t: Textos }) {
  const valor =
    p.tipo === "libre"
      ? `${t.tipos.libre} · ${textoLibre(t.libre.porPersona, p.valor)}`
      : `${p.tipo === "monto" ? "−" : ""}${etiquetaValorPromo(p.tipo, p.valor)}`;
  const cubre =
    p.alcance === "cuenta"
      ? t.cubre.cuenta
      : p.alcance === "producto"
        ? t.cubre.productos.replace("{n}", String(p.productIds.length))
        : t.cubre.categorias.replace("{n}", String(p.categoryIds.length));
  return (
    <span id={id} className="block text-sm text-text-muted [overflow-wrap:anywhere]">
      <span className="block text-text">
        {valor} · {cubre}
      </span>
      <span className="block">
        {p.dias.length === 7 ? t.todosLosDias : etiquetaDias(p.dias, t.dias)} · {t.horario.replace("{desde}", p.horaDesde).replace("{hasta}", p.horaHasta)} ·{" "}
        {t.vigencia.replace("{desde}", p.vigenciaDesde).replace("{hasta}", p.vigenciaHasta)}
      </span>
      {p.tipo !== "libre" && p.limiteUsos !== null && (
        <span className="block" data-testid="usos-promo">
          {usosTexto(p.usosUsados, p.limiteUsos, t.usosConTope, t.usosSinTope)}
        </span>
      )}
    </span>
  );
}
