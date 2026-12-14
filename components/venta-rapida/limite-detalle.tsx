"use client";

import { Component, type ReactNode } from "react";
import type { textosVentaRapida } from "@/bars/la-cautiva/textos-venta-rapida";
import { botonSecundario } from "@/components/acceso/estilos";

type Textos = Pick<typeof textosVentaRapida, "listado">;

/** El aviso de que el listado no cargó, con la vuelta. */
export function ErrorDetalle({ t, etiquetaVolver, onVolver }: { t: Textos; etiquetaVolver: string; onVolver: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 print:hidden">
      <p className="font-semibold text-danger">{t.listado.errorDetalle}</p>
      <button type="button" className={botonSecundario} onClick={onVolver}>
        {etiquetaVolver}
      </button>
    </div>
  );
}

/** `useQuery(detalle)` lanza si falla (NOT_FOUND): se queda en la pantalla con el aviso en vez de caer al error de la ruta. */
export class LimiteDetalle extends Component<
  { t: Textos; etiquetaVolver: string; onVolver: () => void; children: ReactNode },
  { fallo: boolean }
> {
  state = { fallo: false };

  static getDerivedStateFromError() {
    return { fallo: true };
  }

  render() {
    if (!this.state.fallo) return this.props.children;
    return <ErrorDetalle t={this.props.t} etiquetaVolver={this.props.etiquetaVolver} onVolver={this.props.onVolver} />;
  }
}
