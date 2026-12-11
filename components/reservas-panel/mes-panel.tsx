"use client";

import { useConvex, useQuery } from "convex/react";
import { useState } from "react";
import type { BarCopy } from "@/bars";
import { api } from "@/convex/_generated/api";
import { construirCsv } from "./csv";
import { filasDelCsv, moverMes, nombreDeArchivo } from "./mes";
import { VistaMes } from "./vista-mes";

/** Mes de reservas: totales, calendario y exportación; tocar un día abre su agenda (`onDia`). */
export function MesPanel({ mesInicial, onDia, t }: { mesInicial: string; onDia: (fecha: string) => void; t: BarCopy["reservasPanel"] }) {
  const [mes, setMes] = useState(mesInicial);
  const [exportando, setExportando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const convex = useConvex();
  const datos = useQuery(api.reservasPanel.mes, { mes });

  async function exportar() {
    setExportando(true);
    setError(null);
    try {
      const { filas } = await convex.query(api.reservasPanel.exportarMes, { mes });
      const csv = construirCsv(t.mes.encabezados, filasDelCsv(filas, t));
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const enlace = document.createElement("a");
      enlace.href = url;
      enlace.download = nombreDeArchivo(mes, t);
      enlace.click();
      URL.revokeObjectURL(url);
    } catch {
      setError(t.mes.errorExportar);
    } finally {
      setExportando(false);
    }
  }

  return (
    <VistaMes
      mes={mes}
      datos={datos}
      t={t}
      onMes={(delta) => setMes((m) => moverMes(m, delta))}
      onDia={onDia}
      onExportar={exportar}
      exportando={exportando}
      error={error}
    />
  );
}
