import type { textosVentaRapida } from "@/bars/la-cautiva/textos-venta-rapida";
import { botonPrincipal } from "@/components/acceso/estilos";
import { botonTexto, EncabezadoSeccion } from "@/components/panel/piezas";
import { formatearPesos } from "@/lib/carta/dinero";
import { rellenar, textoItems } from "@/lib/venta-rapida/resumen";

type Textos = typeof textosVentaRapida;

export interface TurnoTicket {
  lineas: readonly { productId?: string; atajoId?: string; nombre: string; precioUnitario: number; cantidad: number; subtotal: number }[];
  total: number;
  cantidadItems: number;
  puedeDeshacer: boolean;
}

const paso =
  "grid h-11 w-11 place-items-center rounded-full border border-rule transition hover:border-ornament active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100";

/** S3 S7: el ticket de la venta abierta: líneas con − / +, total, cantidad de ítems, Deshacer y Cerrar. */
export function TicketVivo({
  turno,
  t,
  onAgregar,
  onQuitar,
  onDeshacer,
  onCerrar,
}: {
  turno: TurnoTicket;
  t: Pick<Textos, "ticket" | "items">;
  onAgregar: (producto: { _id: string; nombre: string; precio: number; atajo?: true }) => void;
  onQuitar: (productId: string) => void;
  onDeshacer: () => void;
  onCerrar: () => void;
}) {
  return (
    <aside id="ticket-vivo" aria-label={t.ticket.titulo} className="flex min-w-0 scroll-mt-4 flex-col xl:sticky xl:top-6 xl:max-h-[calc(100dvh-3rem)]">
      <EncabezadoSeccion titulo={t.ticket.titulo}>
        <button
          type="button"
          className={`${botonTexto} aria-disabled:cursor-not-allowed aria-disabled:opacity-50`}
          aria-disabled={!turno.puedeDeshacer}
          onClick={() => turno.puedeDeshacer && onDeshacer()}
        >
          {t.ticket.deshacer}
        </button>
      </EncabezadoSeccion>
      {turno.lineas.length === 0 ? (
        <p className="border-b border-rule px-2 py-5 text-text-muted">{t.ticket.vacioTitulo}</p>
      ) : (
        <ul className="min-h-0 xl:overflow-y-auto">
          {turno.lineas.map((l) => {
            const clave = (l.productId ?? l.atajoId)!;
            return (
            <li key={clave} className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-0.5 border-b border-rule px-2 py-2.5">
              <div className="min-w-0">
                <span className="block leading-tight font-semibold">{l.nombre}</span>
                <span className="text-sm text-text-muted tabular-nums">
                  {rellenar(t.ticket.unidad, { n: l.cantidad, precio: formatearPesos(l.precioUnitario) })}
                </span>
              </div>
              <span className="row-span-2 text-right font-extrabold tabular-nums">{formatearPesos(l.subtotal)}</span>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  className={paso}
                  aria-label={rellenar(t.ticket.restar, { nombre: l.nombre })}
                  onClick={() => onQuitar(clave)}
                >
                  <Signo mas={false} />
                </button>
                <span aria-hidden="true" className="min-w-8 text-center text-lg font-extrabold tabular-nums">
                  {l.cantidad}
                </span>
                <button
                  type="button"
                  className={paso}
                  aria-label={rellenar(t.ticket.sumar, { nombre: l.nombre })}
                  onClick={() => onAgregar({ _id: clave, nombre: l.nombre, precio: l.precioUnitario, ...(l.atajoId === undefined ? {} : { atajo: true as const }) })}
                >
                  <Signo mas />
                </button>
              </div>
            </li>
            );
          })}
        </ul>
      )}
      <footer aria-label={t.ticket.resumen} className="flex flex-col gap-3 px-2 pt-3">
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <span className="rotulo">{t.ticket.totalVendido}</span>
            <b className="tabular-nums">{textoItems(turno.cantidadItems, t.items)}</b>
          </div>
          <span className="cartel block text-4xl tabular-nums">{formatearPesos(turno.total)}</span>
        </div>
        <button type="button" className={botonPrincipal} aria-disabled={false} onClick={onCerrar}>
          {t.ticket.cerrar}
        </button>
      </footer>
    </aside>
  );
}

function Signo({ mas }: { mas: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
      <path d={mas ? "M5 12h14M12 5v14" : "M5 12h14"} />
    </svg>
  );
}
