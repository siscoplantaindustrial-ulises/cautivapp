import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { Bar } from "@/bars";

/**
 * Brand icon: the transparent moon mark from `theme.icono`, centred over the bar's night
 * background when `fondo` is set. `margen` leaves the safe zone for maskable icons.
 * Any-purpose icons pass no `fondo` and keep the transparency; maskable and apple icons
 * must be opaque (iOS and Android fill transparent pixels), so they pass the night color.
 */
export async function iconoLuna(
  { bar, theme }: Bar,
  lado: number,
  { margen = 0, fondo }: { margen?: number; fondo?: string } = {},
) {
  const interior = lado * (1 - margen * 2);
  const png = await readFile(join(process.cwd(), "public", theme.icono), "base64");
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: fondo ?? "transparent",
        }}
      >
        {/* ImageResponse renders its own <img> (Satori), not the DOM one; next/image does not apply. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`data:image/png;base64,${png}`} width={interior} height={interior} alt={bar.nombre} />
      </div>
    ),
    { width: lado, height: lado },
  );
}
