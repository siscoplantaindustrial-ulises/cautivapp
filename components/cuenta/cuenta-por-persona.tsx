import type { ReactNode } from "react";
import { TEXTOS_CUENTA as t } from "@/bars/la-cautiva/textos-cuenta";
import { insignia, insigniaAcento } from "@/components/acceso/estilos";
import { formatearPesos } from "@/lib/carta/dinero";
import { LibreEnCuenta } from "@/components/cuenta/etiqueta-libre";
import { EtiquetaPromo } from "@/components/promos-panel/etiqueta-promo";
import type { EstadoItemCuenta, VistaPorPersona } from "@/lib/cuenta/cuenta";

/** What a row hands to the actions slot: enough for a claim / share / pick button, never who paid. */
export type ContextoItem = { itemId: string; personaId: string | null; estado: EstadoItemCuenta; compartido: boolean };

export type AccionesCuentaPorPersona = {
  /** Under each item row (T4: "es mío", "compartir"). */
  item?: (c: ContextoItem) => ReactNode;
  /** How the row looks: muted (the table's), highlighted (mine) or as usual. */
  tono?: (c: ContextoItem) => "atenuado" | "destacado" | undefined;
  /** Under the header of each person's group (T4: "pagar lo de María"). `null` is the "sin asignar" group. */
  grupo?: (personaId: string | null) => ReactNode;
};

export function EstadoItem({ estado }: { estado: EstadoItemCuenta }) {
  if (estado === "pagado") return <span className="text-sm font-semibold text-success">✓ {t.pagado}</span>;
  if (estado === "enProceso") return <span className={insigniaAcento}>{t.enProceso}</span>;
  return <span className={insignia}>{t.pendiente}</span>;
}

function Fila({
  nombre,
  opciones,
  cantidad,
  monto,
  detalle,
  estado,
  accion,
  promo,
  textoPromo,
  libre,
  tono,
  sinPendiente = false,
}: {
  /** The diner's bill: «Pendiente» on every row says nothing, so only paid or in process show. */
  sinPendiente?: boolean;
  tono?: "atenuado" | "destacado";
  nombre: string;
  opciones: string[];
  cantidad: number;
  monto: number;
  detalle: string | null;
  estado: EstadoItemCuenta;
  accion?: ReactNode;
  promo?: { nombre: string; descuento: number };
  textoPromo?: string;
  libre?: { rol: "cobro" | "porLaLibre"; precioUnitario: number };
}) {
  return (
    <li className={`flex flex-col gap-2 border-b border-dashed border-rule py-3 last:border-0 ${tono === "atenuado" ? "text-text-muted" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className={`${sinPendiente ? "" : "truncate "}${tono === "atenuado" ? "font-medium" : "font-semibold"}`}>
            {cantidad} × {nombre}
          </span>
          {opciones.length > 0 && <span className="text-sm text-text-muted">{opciones.join(" · ")}</span>}
          {detalle && <span className="text-sm text-text-muted">{detalle}</span>}
          <EtiquetaPromo promo={promo} texto={textoPromo} />
          <LibreEnCuenta libre={libre} precioUnitario={libre?.precioUnitario} />
        </div>
        <span className="cifras shrink-0 whitespace-nowrap">{formatearPesos(monto)}</span>
      </div>
      {(!sinPendiente || estado !== "pendiente" || accion) && (
        <div className="flex flex-wrap items-center gap-2">
          {(!sinPendiente || estado !== "pendiente") && <EstadoItem estado={estado} />}
          {accion}
        </div>
      )}
    </li>
  );
}

function Grupo({ nombre, nota, resumen, abierto, plano = false, children }: { /** The diner's bill: rows with a line between them instead of a box each. */ plano?: boolean; nombre: string; nota?: string; resumen: ReactNode; abierto: boolean; children: ReactNode }) {
  return (
    <details open={abierto} className={`group ${plano ? "border-b border-dashed border-rule last:border-0" : "rounded-xl border border-rule bg-surface/60"}`}>
      <summary className={`flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 py-2 ${plano ? "" : "px-4"} [&::-webkit-details-marker]:hidden`}>
        <span className="flex min-w-0 items-center gap-2">
          <span aria-hidden className="text-text-muted transition group-open:rotate-90">▸</span>
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-semibold">{nombre}</span>
            {nota && <span className="text-sm text-text-muted">{nota}</span>}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end whitespace-nowrap text-right">{resumen}</span>
      </summary>
      <div className={plano ? "pb-2 pl-6" : "px-4 pb-2"}>{children}</div>
    </details>
  );
}

/**
 * pago-por-items S4 S11: the bill grouped by person, each group collapsible (a table of 10 stays compact: with more than
 * 4 groups only the ones that still owe something start open). Each item shows its share and whether it is paid, in process
 * or pending. T4 adds its diner actions through `acciones` and does not touch the layout.
 */
export function CuentaPorPersona({
  vista,
  acciones,
  promos,
  textoPromo,
  libres,
  comensal,
}: {
  vista: VistaPorPersona;
  /** «Mi mesa»: the groups start closed, except the diner's own one («Soy …») or the only one there is. */
  comensal?: { soy: string | null };
  acciones?: AccionesCuentaPorPersona;
  /** promos RF2 (solo personal): la promo de cada ítem por id y el texto de su etiqueta. */
  promos?: Record<string, { nombre: string; descuento: number }>;
  textoPromo?: string;
  /** promo-libre (staff y comensal): la libre de cada ítem por id y, para la de cobro, su monto por persona. */
  libres?: Record<string, { rol: "cobro" | "porLaLibre"; precioUnitario: number }>;
}) {
  const pocos = vista.personas.length + 1 <= 4;
  const unico = vista.personas.length + (vista.sinAsignar.items.length > 0 ? 1 : 0) === 1;
  return (
    <div className={`flex flex-col ${comensal ? "" : "gap-3"}`} aria-label={t.porPersona.titulo}>
      {vista.personas.map((p) => (
        <Grupo
          key={p.id}
          plano={comensal !== undefined}
          nombre={p.nombre}
          abierto={comensal ? unico || p.id === comensal.soy : pocos || p.falta > 0}
          resumen={
            <>
              <span className="cifras font-semibold">{formatearPesos(p.subtotal)}</span>
              {p.saldada ? (
                <span className="text-sm font-semibold text-success">✓ {t.porPersona.alDia}</span>
              ) : (
                p.falta > 0 && (!comensal || p.falta !== p.subtotal) && <span className="cifras text-sm text-text-muted">{t.porPersona.falta(formatearPesos(p.falta))}</span>
              )}
            </>
          }
        >
          {acciones?.grupo?.(p.id)}
          {p.items.length === 0 ? (
            <p className="py-3 text-sm text-text-muted">{t.porPersona.sinItems}</p>
          ) : (
            <ul>
              {p.items.map((i) => (
                <Fila
                  key={i.itemId}
                  nombre={i.nombre}
                  opciones={i.opciones}
                  cantidad={i.cantidad}
                  monto={i.monto}
                  detalle={i.bonificado ? t.porPersona.bonificado : i.compartido ? `${t.porPersona.compartido} · ${t.porPersona.suParte(formatearPesos(i.monto))}` : null}
                  estado={i.estado}
                  sinPendiente={comensal !== undefined}
                  promo={promos?.[i.itemId]}
                  textoPromo={textoPromo}
                  libre={libres?.[i.itemId]}
                  tono={acciones?.tono?.({ itemId: i.itemId, personaId: p.id, estado: i.estado, compartido: i.compartido })}
                  accion={acciones?.item?.({ itemId: i.itemId, personaId: p.id, estado: i.estado, compartido: i.compartido })}
                />
              ))}
            </ul>
          )}
          {comensal && vista.sinAsignar.items.length > 0 && <p className="pb-2 text-sm text-text-muted">{t.porPersona.incluyeDeTodos}</p>}
        </Grupo>
      ))}
      {vista.sinAsignar.items.length > 0 && (
        <Grupo
          plano={comensal !== undefined}
          nombre={t.porPersona.sinAsignar}
          nota={comensal && vista.personas.length > 0 ? t.porPersona.yaSumado : undefined}
          abierto={comensal ? unico : pocos}
          resumen={<span className="cifras font-semibold">{formatearPesos(vista.sinAsignar.total)}</span>}
        >
          {acciones?.grupo?.(null)}
          <p className="pt-1 text-sm text-text-muted">{t.porPersona.sinAsignarAyuda}</p>
          <ul>
            {vista.sinAsignar.items.map((i) => (
              <Fila
                key={i.itemId}
                nombre={i.nombre}
                opciones={i.opciones}
                cantidad={i.cantidad}
                monto={i.neto}
                detalle={i.bonificado ? t.porPersona.bonificado : null}
                estado={i.estado}
                sinPendiente={comensal !== undefined}
                promo={promos?.[i.itemId]}
                textoPromo={textoPromo}
                libre={libres?.[i.itemId]}
                tono={acciones?.tono?.({ itemId: i.itemId, personaId: null, estado: i.estado, compartido: true })}
                accion={acciones?.item?.({ itemId: i.itemId, personaId: null, estado: i.estado, compartido: true })}
              />
            ))}
          </ul>
        </Grupo>
      )}
    </div>
  );
}
