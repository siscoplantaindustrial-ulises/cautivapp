/** Reglas puras del aviso del día de la reserva (docs/features/reservas.md S9). Sin acceso al navegador. */

import type { Soporte } from "@/lib/avisos/push";

/**
 * Qué mostrar en `/reserva/<token>`:
 * - `oculto`: el aviso no se ofrece (el dispositivo no admite push o no está configurado, o el recordatorio
 *   ya no puede salir porque pasaron las 12:00 del día o la reserva ya no está activa).
 * - `bloqueado`: el navegador bloqueó las notificaciones; se explica cómo habilitarlas.
 * - `ofrecer` / `activo`: botón "Avisarme" / "Ya no avisarme".
 */
export type EstadoAviso = "oculto" | "ofrecer" | "activo" | "bloqueado";

export function estadoAviso(entrada: {
  /** `null` mientras se lee el navegador o el servidor. */
  soporte: Soporte | null;
  activo: boolean | null;
  /** Instante del recordatorio según el servidor; `null` si ya no es posible. */
  recordatorioEn: number | null;
}): EstadoAviso {
  const { soporte, activo, recordatorioEn } = entrada;
  if (soporte === null || activo === null) return "oculto";
  if (soporte === "sin-soporte" || soporte === "sin-configurar") return "oculto";
  if (recordatorioEn === null) return "oculto";
  if (activo) return "activo";
  return soporte === "bloqueado" ? "bloqueado" : "ofrecer";
}
