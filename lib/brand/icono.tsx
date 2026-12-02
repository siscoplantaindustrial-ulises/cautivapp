import { ImageResponse } from "next/og";
import type { Bar } from "@/bars";

/**
 * Typographic logotype icon (initials over the bar's night colors) until the
 * real logo arrives (spec §14). `margen` leaves the safe zone for maskable icons.
 */
export function iconoTipografico({ bar, theme }: Bar, lado: number, margen = 0) {
  const c = theme.colores.noche;
  const interior = lado * (1 - margen * 2);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: c.bg,
        }}
      >
        <div
          style={{
            width: interior,
            height: interior,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: interior * 0.18,
            border: `${Math.max(2, interior * 0.035)}px solid ${c.primary}`,
            color: c.primary,
            fontSize: interior * 0.48,
            fontWeight: 900,
            letterSpacing: -interior * 0.02,
            fontFamily: "serif",
          }}
        >
          {bar.iniciales}
        </div>
      </div>
    ),
    { width: lado, height: lado },
  );
}
