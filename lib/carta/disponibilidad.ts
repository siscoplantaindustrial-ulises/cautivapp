export interface EstadoDisponibilidad {
  disponible: boolean;
  agotadoHasta: number | null;
  hastaNuevoAviso: boolean;
}

export interface TextosEstado {
  disponible: string;
  /** Con {hora}. */
  agotadoHasta: string;
  hastaNuevoAviso: string;
}

/** "HH:MM" en el reloj de `zona` (la del bar, nunca la del dispositivo). */
export function horaDelBar(ms: number, zona: string): string {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: zona,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const p = (tipo: string) => partes.find((x) => x.type === tipo)?.value ?? "00";
  return `${String(Number(p("hour")) % 24).padStart(2, "0")}:${p("minute")}`;
}

/** "Disponible" / "Agotado hasta 04:00" / "Agotado hasta nuevo aviso" (S5, R6). */
export function etiquetaDisponibilidad(p: EstadoDisponibilidad, zona: string, textos: TextosEstado): string {
  if (p.disponible) return textos.disponible;
  if (p.hastaNuevoAviso || p.agotadoHasta === null) return textos.hastaNuevoAviso;
  return textos.agotadoHasta.replace("{hora}", horaDelBar(p.agotadoHasta, zona));
}
