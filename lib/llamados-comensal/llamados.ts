import { ConvexError } from "convex/values";
import { largoVisible } from "@/convex/_lib/texto";
import { MOTIVOS, MOTIVO_ROTULO, TEXTO_MAX, type Motivo } from "@/convex/_lib/llamados";

/** llamar-mozo (S1 S2 S4 S5), diner side: pure logic of the temporary on-screen button. */

export { MOTIVOS, MOTIVO_ROTULO, TEXTO_MAX };
export type { Motivo };

export type EstadoLlamado = "activo" | "atendido" | "cancelado";

/** L6: tras el "Voy" el comensal sigue viendo "El mozo va para tu mesa" durante 2 minutos. */
export const VOY_VISIBLE_MS = 120_000;

export const TEXTO_ERROR_GENERICO = "No pudimos avisar al mozo. Probá de nuevo.";
const TEXTO_EXISTENTE = "Ya avisamos al mozo por esto. Mirá el estado acá abajo.";

const ESTADO: Record<EstadoLlamado, string> = {
  activo: "Avisamos al mozo",
  atendido: "El mozo va para tu mesa",
  cancelado: "Cancelado",
};

export function textoEstado(estado: EstadoLlamado): string {
  return ESTADO[estado];
}

/** S1: "otro" needs 1 to 80 characters; counted trimmed, like the server. */
export function validarTextoOtro(crudo: string) {
  const texto = crudo.trim();
  const usados = largoVisible(texto);
  return { valido: texto !== "" && usados <= TEXTO_MAX, texto, usados, restantes: TEXTO_MAX - usados };
}

/**
 * RF2 (L6): `activo` calls, plus the latest `atendido` one ("Voy") while its `atendidoEn` is at
 * most 2 minutes old; cancelled calls never show. Newest first.
 */
export function llamadosVisibles<T extends { estado: string; creadoEn: number; atendidoEn: number | null }>(
  llamados: readonly T[],
  ahora: number,
): T[] {
  const activos = llamados.filter((l) => l.estado === "activo");
  const voy = llamados
    .filter((l) => l.estado === "atendido" && l.atendidoEn !== null && ahora - l.atendidoEn <= VOY_VISIBLE_MS)
    .sort((a, b) => (b.atendidoEn ?? 0) - (a.atendidoEn ?? 0))
    .slice(0, 1);
  return [...activos, ...voy].sort((a, b) => b.creadoEn - a.creadoEn);
}

export type RespuestaCrear =
  | { ok: true; id: string; existente: boolean }
  | { ok: false; motivo: "muy_seguido"; mensaje: string; esperarMs: number };

export type ResultadoCrear =
  | { tipo: "creado" }
  | { tipo: "existente"; mensaje: string }
  | { tipo: "espera"; mensaje: string; segundos: number };

/** S4 duplicate shows the existing call; S5 rate limit shows the server message and the wait. */
export function resolverCrear(r: RespuestaCrear): ResultadoCrear {
  if (!r.ok) return { tipo: "espera", mensaje: r.mensaje, segundos: Math.ceil(r.esperarMs / 1000) };
  return r.existente ? { tipo: "existente", mensaje: TEXTO_EXISTENTE } : { tipo: "creado" };
}

/** Plain Spanish for a server error: the ConvexError `message`, else a generic text. */
export function mensajeDeLlamado(error: unknown): string {
  if (error instanceof ConvexError) {
    const data: unknown = error.data;
    if (typeof data === "object" && data !== null) {
      const { message } = data as { message?: unknown };
      if (typeof message === "string" && message !== "") return message;
    }
  }
  return TEXTO_ERROR_GENERICO;
}
