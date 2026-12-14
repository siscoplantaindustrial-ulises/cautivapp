"use client";

import { usePaginatedQuery } from "convex/react";
import { useState } from "react";
import { textosVentaRapida as t } from "@/bars/la-cautiva/textos-venta-rapida";
import { api } from "@/convex/_generated/api";
import { DetalleTurno } from "./detalle-turno";
import { ListaHistorial } from "./lista-historial";
import { PestanasVentaRapida } from "./pestanas";

const TAMANO_PAGINA = 20;

/** `/panel/venta-rapida/historial` (venta-rapida S5): ventas cerradas, la más nueva primero, con su detalle y exportaciones. */
export function PantallaHistorial({ zonaHoraria, nombreBar }: { zonaHoraria: string; nombreBar: string }) {
  const { results, status, loadMore } = usePaginatedQuery(api.ventaRapida.historial, {}, { initialNumItems: TAMANO_PAGINA });
  const [elegido, setElegido] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 print:hidden">
        <h1 className="cartel text-4xl">{t.titulo}</h1>
        <PestanasVentaRapida activa="historial" t={t} />
      </div>
      {elegido !== null ? (
        <DetalleTurno
          turnoId={elegido}
          zonaHoraria={zonaHoraria}
          nombreBar={nombreBar}
          etiquetaVolver={t.exportar.volverAlHistorial}
          onVolver={() => setElegido(null)}
        />
      ) : status === "LoadingFirstPage" ? (
        <p role="status" className="text-text-muted">
          {t.historial.cargando}
        </p>
      ) : (
        <ListaHistorial filas={results} estado={status} zonaHoraria={zonaHoraria} t={t} onElegir={setElegido} onMas={() => loadMore(TAMANO_PAGINA)} />
      )}
    </div>
  );
}
