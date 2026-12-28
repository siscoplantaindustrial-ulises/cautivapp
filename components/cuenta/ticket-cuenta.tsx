import { TEXTOS_CUENTA as t } from "@/bars/la-cautiva/textos-cuenta";
import { tarjeta } from "@/components/acceso/estilos";
import type { Cuenta } from "@/convex/_lib/cuenta";
import { formatearPesos } from "@/lib/carta/dinero";
import { unirIguales, vistaCuenta, vistaPorPersona } from "@/lib/cuenta/cuenta";
import { LibreEnCuenta } from "@/components/cuenta/etiqueta-libre";
import { EtiquetaPromo } from "@/components/promos-panel/etiqueta-promo";
import { CuentaPorPersona, type AccionesCuentaPorPersona } from "@/components/cuenta/cuenta-por-persona";

function Linea({ etiqueta, monto, fuerte }: { etiqueta: string; monto: number; fuerte?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${fuerte ? "cartel text-2xl" : ""}`}>
      <dt>{etiqueta}</dt>
      <dd className="cifras">{formatearPesos(monto)}</dd>
    </div>
  );
}

/** promos RF2: la promo aplicada de cada ítem vivo, por id de ítem. */
function promosPorItem(c: Cuenta) {
  const out: Record<string, { nombre: string; descuento: number }> = {};
  for (const i of c.items) if (!i.anulado && i.itemId !== undefined && i.promo !== undefined) out[i.itemId] = i.promo;
  return out;
}

/** promo-libre: la libre de cada ítem (la del cobro y la de «por la libre») por id de ítem, para la vista agrupada. */
function libresPorItem(c: Cuenta) {
  const out: Record<string, { rol: "cobro" | "porLaLibre"; precioUnitario: number }> = {};
  for (const i of c.items) if (!i.anulado && i.itemId !== undefined && i.promoLibre !== undefined) out[i.itemId] = { rol: i.promoLibre.rol, precioUnitario: i.precioUnitario };
  return out;
}

/** cuenta-en-vivo S1 S2 S12: la cuenta de la mesa como ticket. Sin datos de quién pagó (R3). */
export function TicketCuenta({ cuenta: original, acciones, textoPromo, comensal }: { cuenta: Cuenta; /** «Mi mesa»: the short version for the diner. Only their own group starts open and the totals say only what matters. */ comensal?: { soy: string | null }; /** promos RF2: solo el personal pasa el texto de la etiqueta; el comensal no (S12). */ textoPromo?: string; /** pago-por-items: actions under each item / person in the grouped view (T4). */ acciones?: AccionesCuentaPorPersona }) {
  // Identical items in one line, never mixing people. With actions each row needs its own item, so nothing is joined.
  const cuenta = acciones === undefined ? unirIguales(original) : original;
  const v = vistaCuenta(cuenta);
  // pago-por-items S4: with people on the table the items are grouped by name; without them the ticket is as it was.
  const porPersona = vistaPorPersona(cuenta);
  // promos RF2: la promo de cada ítem por id, para la vista agrupada (solo con `textoPromo`).
  const promos = textoPromo === undefined ? undefined : promosPorItem(cuenta);
  // The diner with nothing paid nor discounted sees one line: every other one would repeat the same amount or a zero.
  const soloTotal = comensal !== undefined && cuenta.saldo === cuenta.consumo;
  return (
    <section aria-label={t.titulo} className={`${tarjeta} flex flex-col gap-4`}>
      <h2 className="cartel text-2xl">{t.titulo}</h2>
      {v.vacia ? (
        <p className="font-serif text-lg text-text-muted italic">{t.vacia}</p>
      ) : (
        <>
          {porPersona ? (
            <CuentaPorPersona vista={porPersona} acciones={acciones} promos={promos} textoPromo={textoPromo} libres={libresPorItem(cuenta)} comensal={comensal} />
          ) : (
          <ul className="flex flex-col gap-3">
            {cuenta.items.map((i, n) => (
              <li key={n} className="flex items-start justify-between gap-3 border-b border-dashed border-rule pb-3 last:border-0">
                <div className="flex flex-col">
                  <span className={i.anulado ? "line-through text-text-muted" : "font-semibold"}>
                    {i.cantidad} × {i.nombre}
                    {i.anulado && <span className="sr-only"> ({t.anulado})</span>}
                  </span>
                  {i.opciones.length > 0 && (
                    <span className={`text-sm text-text-muted ${i.anulado ? "line-through" : ""}`}>{i.opciones.join(" · ")}</span>
                  )}
                  {!i.anulado && v.items[n].conDescuento && (
                    <span className="text-sm font-semibold text-success">{t.conDescuento(formatearPesos(v.items[n].descuento))}</span>
                  )}
                  {!i.anulado && <EtiquetaPromo promo={i.promo} texto={textoPromo} />}
                  {!i.anulado && <LibreEnCuenta libre={i.promoLibre} precioUnitario={i.precioUnitario} />}
                  {!i.anulado && i.pagado && <span className="text-sm font-semibold text-success">✓ {t.pagado}</span>}
                  {!i.anulado && !i.pagado && i.enProceso && <span className="text-sm font-semibold text-text-muted">{t.enProceso}</span>}
                </div>
                {!i.anulado && (
                  <span className="cifras flex shrink-0 flex-col items-end whitespace-nowrap">
                    {v.items[n].conDescuento && <span className="text-sm text-text-muted line-through">{formatearPesos(i.subtotal)}</span>}
                    <span>{formatearPesos(v.items[n].conDescuento ? v.items[n].neto : i.subtotal)}</span>
                  </span>
                )}
              </li>
            ))}
          </ul>
          )}
          {cuenta.promos !== undefined && (
            // promos-2x1-claro S5 L5: una línea por promo; explica parte de «Descuentos», no cambia ningún total.
            <ul aria-label={t.promosAplicadas} className="flex flex-col gap-1 border-t-2 border-dashed border-rule pt-3 text-sm font-semibold text-success">
              {cuenta.promos.map((p, n) => (
                <li key={n} data-testid="linea-promo">
                  {p.tipo === "dosPorUno" ? t.lineas.promo2x1(formatearPesos(p.descuento)) : t.lineas.promo(p.nombre, formatearPesos(p.descuento))}
                </li>
              ))}
            </ul>
          )}
          <dl className="flex flex-col gap-1 border-t-2 border-dashed border-rule pt-3">
            {!soloTotal && <Linea etiqueta={t.lineas.consumo} monto={cuenta.consumo} />}
            {v.mostrarDescuentos && <Linea etiqueta={t.lineas.descuentos} monto={-cuenta.descuentos} />}
            {(comensal === undefined || cuenta.pagado !== 0) && <Linea etiqueta={t.lineas.pagado} monto={cuenta.pagado} />}
            {v.mostrarEnProceso && <Linea etiqueta={t.lineas.enProceso} monto={cuenta.enProceso} />}
            <Linea etiqueta={v.aFavor ? t.lineas.aFavor : soloTotal ? t.lineas.total : comensal ? t.lineas.faltaPagar : t.lineas.saldo} monto={v.saldoMostrado} fuerte />
          </dl>
        </>
      )}
    </section>
  );
}
