import { laCautiva } from "./la-cautiva";
import type { Bar } from "./types";

/** Registry of establishments. `BAR_ID` must be one of these keys. */
export const bars: Record<string, Bar> = {
  "la-cautiva": laCautiva,
};

export const barIds = Object.keys(bars);

export function findBar(id: string | undefined): Bar | undefined {
  if (!id || !Object.hasOwn(bars, id)) return undefined;
  return bars[id];
}

export type { Bar, BarCopy, BarIdentity, BarTheme, Clima, ColorToken, FotoAmbiente, Icono, MensajesApi, NavItem, Paleta, TextosAuditoria, TextosRecibos } from "./types";
