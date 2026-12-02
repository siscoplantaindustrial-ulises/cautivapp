import { rellenar } from "@/lib/acceso/personal";

/** A variant group as the Plato screen needs it to choose options. */
export interface GrupoEleccion {
  _id: string;
  minimo: number;
  maximo: number;
  obligatorio: boolean;
  opciones: { _id: string }[];
}

/** Chosen option ids per group id. */
export type Seleccion = Record<string, string[]>;

export interface TextosRegla {
  /** "{cantidad}" */
  exacto: string;
  /** "{maximo}" */
  hasta: string;
  /** "{minimo}", "{maximo}" */
  entre: string;
  obligatorio: string;
}

/**
 * Taps an option. A single-choice group (maximo 1) replaces its choice; tapping the chosen
 * option clears it only when the group is optional. Other groups toggle, never past maximo.
 */
export function alternarOpcion(seleccion: Seleccion, grupo: GrupoEleccion, opcionId: string): Seleccion {
  const actuales = seleccion[grupo._id] ?? [];
  const elegida = actuales.includes(opcionId);
  let nuevas: string[];
  if (grupo.maximo === 1) {
    nuevas = elegida ? (grupo.obligatorio ? actuales : []) : [opcionId];
  } else if (elegida) {
    nuevas = actuales.filter((id) => id !== opcionId);
  } else {
    nuevas = actuales.length >= grupo.maximo ? actuales : [...actuales, opcionId];
  }
  return { ...seleccion, [grupo._id]: nuevas };
}

/** The chosen ids that still exist on the plato, in group order (stale ones are dropped). */
export function opcionesElegidas(seleccion: Seleccion, grupos: readonly GrupoEleccion[]): string[] {
  return grupos.flatMap((grupo) => {
    const vigentes = new Set(grupo.opciones.map((o) => o._id));
    return (seleccion[grupo._id] ?? []).filter((id) => vigentes.has(id));
  });
}

/** The rule of a group in the diner's words, e.g. "Obligatorio · Elegí 1" or "Hasta 2". */
export function reglaGrupo(grupo: GrupoEleccion, t: TextosRegla): string {
  const minimo = grupo.obligatorio ? Math.max(grupo.minimo, 1) : grupo.minimo;
  let regla: string;
  if (minimo === grupo.maximo) regla = rellenar(t.exacto, { cantidad: minimo });
  else if (minimo === 0) regla = rellenar(t.hasta, { maximo: grupo.maximo });
  else regla = rellenar(t.entre, { minimo, maximo: grupo.maximo });
  return grupo.obligatorio ? `${t.obligatorio} · ${regla}` : regla;
}
