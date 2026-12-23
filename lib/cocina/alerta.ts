/** Reglas puras de la ventana de avisos de cocina: qué comandas tienen que titilar. */

/** Lo marcado como visto y todavía sin empezar vuelve a avisar pasado este tiempo. */
export const REINSISTIR_MS = 3 * 60_000;

type ItemAvisable = { _id: string; estadoPreparacion: string; anulado: boolean };

export const sinEmpezar = <I extends ItemAvisable>(items: readonly I[]): I[] =>
  items.filter((i) => !i.anulado && i.estadoPreparacion === "pendiente");

/**
 * Comandas con algún ítem sin empezar que nadie vio, o que se vio hace `REINSISTIR_MS` o más.
 * `vistos` va por ítem, así lo que se agrega después a una comanda ya vista vuelve a avisar.
 */
export function porAvisar<P extends { items: readonly ItemAvisable[] }>(
  pedidos: readonly P[],
  vistos: ReadonlyMap<string, number>,
  ahora: number,
): P[] {
  return pedidos.filter((p) =>
    sinEmpezar(p.items).some((i) => {
      const visto = vistos.get(i._id);
      return visto === undefined || ahora - visto >= REINSISTIR_MS;
    }),
  );
}
