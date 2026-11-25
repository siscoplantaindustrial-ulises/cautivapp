import { ConvexError } from "convex/values";
import { MOTIVOS, MOTIVO_ROTULO, TEXTO_MAX, type Motivo } from "@/convex/_lib/llamados";

/** llamar-mozo (S1 S2 S4 S5), diner side: pure logic of the temporary on-screen button. */

export { MOTIVOS, MOTIVO_ROTULO, TEXTO_MAX };
export type { Motivo };

export type EstadoLlamado = "activo" | "en_camino" | "atendido" | "cancelado";

export const TEXTO_ERROR_GENERICO = "No pudimos avisar al mozo. Probá de nuevo.";
const TEXTO_EXISTENTE = "Ya avisamos al mozo por esto. Mirá el estado acá abajo.";

const ESTADO: Record<EstadoLlamado, string> = {
  activo: "Avisamos al mozo",
  en_camino: "El mozo va para tu mesa",
  atendido: "Atendido",
  cancelado: "Cancelado",
};

export function textoEstado(estado: EstadoLlamado): string {
  return ESTADO[estado];
}

/** S1: "otro" needs 1 to 80 characters; counted trimmed, like the server. */
export function validarTextoOtro(crudo: string) {
  const texto = crudo.trim();
  return { valido: texto !== "" && texto.length <= TEXTO_MAX, texto, usados: texto.length, restantes: TEXTO_MAX - texto.length };
}

/** RF2, kept simple: only pending calls (activo, en_camino) show, newest first. */
export function llamadosVisibles<T extends { estado: string; creadoEn: number }>(llamados: readonly T[]): T[] {
  return llamados
    .filter((l) => l.estado === "activo" || l.estado === "en_camino")
    .sort((a, b) => b.creadoEn - a.creadoEn);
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
