"use client";

import { usePaginatedQuery } from "convex/react";
import type { BarCopy } from "@/bars";
import { botonSecundario } from "@/components/acceso/estilos";
import { EncabezadoPanel, pantallaPanel } from "@/components/panel/piezas";
import { api } from "@/convex/_generated/api";

const TAMANO_PAGINA = 25;

/** Panel > Quejas y reseñas: solo lectura, de la más nueva a la más vieja. */
export function PantallaOpiniones({ t }: { t: BarCopy["opiniones"] }) {
  const { results, status, loadMore } = usePaginatedQuery(api.opiniones.lista, {}, { initialNumItems: TAMANO_PAGINA });

  return (
    <div className={pantallaPanel}>
      <EncabezadoPanel titulo={t.titulo} nota={t.panel.nota} />
      {status === "LoadingFirstPage" ? (
        <p role="status" className="text-text-muted">
          {t.panel.cargando}
        </p>
      ) : results.length === 0 ? (
        <p className="text-text-muted">{t.panel.vacio}</p>
      ) : (
        <ul className="border-t border-rule">
          {results.map((o) => (
            <li key={o.id} className="flex flex-col gap-1 border-b border-rule px-2 py-4">
              <time dateTime={o.dia} className="cifras text-sm text-text-muted">
                {o.dia.split("-").reverse().join("/")}
              </time>
              <p className="max-w-prose whitespace-pre-wrap [overflow-wrap:anywhere]">{o.texto}</p>
            </li>
          ))}
        </ul>
      )}
      {(status === "CanLoadMore" || status === "LoadingMore") && (
        <div>
          <button type="button" className={botonSecundario} disabled={status === "LoadingMore"} onClick={() => loadMore(TAMANO_PAGINA)}>
            {t.panel.mas}
          </button>
        </div>
      )}
    </div>
  );
}
