import type { textosVentaRapida } from "@/bars/la-cautiva/textos-venta-rapida";
import { botonPrincipal, botonSecundario } from "@/components/acceso/estilos";
import { formatearPesos } from "@/lib/carta/dinero";
import { rellenar, textoItems } from "@/lib/venta-rapida/resumen";

type Textos = typeof textosVentaRapida;

export interface TurnoTicket {
  lineas: readonly { productId: string; nombre: string; precioUnitario: number; cantidad: number; subtotal: number }[];
  total: number;
  cantidadItems: number;
  puedeDeshacer: boolean;
}

const paso =
  "grid h-11 w-11 place-items-center rounded-full border border-rule bg-bg transition hover:border-ornament active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100";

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
  onAgregar: (producto: { _id: string; nombre: string; precio: number }) => void;
  onQuitar: (productId: string) => void;
  onDeshacer: () => void;
  onCerrar: () => void;
}) {
  const puedeCerrar = turno.cantidadItems > 0;
  return (
    <aside
      id="ticket-vivo"
      aria-label={t.ticket.titulo}
      className="papel flex min-w-0 scroll-mt-4 flex-col xl:self-start"
    >
      <div className="border-b border-rule px-4 pt-4 pb-2">
        <h2 className="cartel text-2xl">{t.ticket.titulo}</h2>
      </div>
      {turno.lineas.length === 0 ? (
        <div className="m-4 rounded-xl border border-dashed border-ornament p-5 text-center text-text-muted">
          <b className="cartel mb-1 block text-xl text-text">{t.ticket.vacioTitulo}</b>
          <span className="xl:hidden">{t.ticket.vacioTextoChico}</span>
          <span className="max-xl:hidden">{t.ticket.vacioTexto}</span>
        </div>
      ) : (
        <ul className="px-4 py-1">
          {turno.lineas.map((l) => (
            <li key={l.productId} className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-0.5 border-b border-rule py-2.5 last:border-b-0">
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
                  onClick={() => onQuitar(l.productId)}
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
                  onClick={() => onAgregar({ _id: l.productId, nombre: l.nombre, precio: l.precioUnitario })}
                >
                  <Signo mas />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <footer aria-label={t.ticket.resumen} className="border-t-2 border-accent/40 px-4 pt-3 pb-4">
        <div className="flex items-baseline justify-between">
          <span className="rotulo">{t.ticket.totalVendido}</span>
          <b className="tabular-nums">{textoItems(turno.cantidadItems, t.items)}</b>
        </div>
        <span className="cartel block text-4xl tabular-nums">{formatearPesos(turno.total)}</span>
        <div className="mt-3 grid grid-cols-[auto_1fr] gap-2">
          <button
            type="button"
            className={`${botonSecundario} aria-disabled:cursor-not-allowed aria-disabled:opacity-50`}
            aria-disabled={!turno.puedeDeshacer}
            onClick={() => turno.puedeDeshacer && onDeshacer()}
          >
            {t.ticket.deshacer}
          </button>
          <button
            type="button"
            className={`${botonPrincipal} aria-disabled:cursor-not-allowed aria-disabled:opacity-50`}
            aria-disabled={!puedeCerrar}
            aria-describedby={puedeCerrar ? undefined : "cerrar-porque"}
            onClick={() => puedeCerrar && onCerrar()}
          >
            {t.ticket.cerrar}
          </button>
        </div>
        {!puedeCerrar && (
          <p id="cerrar-porque" className="mt-2 text-sm text-text-muted">
            {t.ticket.cerrarPorQue}
          </p>
        )}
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
