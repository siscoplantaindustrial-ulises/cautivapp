/** Grace period for the very first connection to the backend (ADR-005). */
export const GRACIA_MS = 5000;

export interface EstadoConexion {
  /** `navigator.onLine`. */
  navegadorOnline: boolean;
  /** Convex WebSocket currently connected. */
  socketConectado: boolean;
  /** Convex WebSocket connected at least once since the page loaded. */
  algunaVezConecto: boolean;
  msDesdeInicio: number;
}

/** Whether staff screens must show the "sin conexión" banner. */
export function hayQueAvisar(estado: EstadoConexion): boolean {
  if (!estado.navegadorOnline) return true;
  if (estado.socketConectado) return false;
  if (estado.algunaVezConecto) return true;
  return estado.msDesdeInicio >= GRACIA_MS;
}
