import QRCode from "qrcode";

/** Quiet zone, in modules, around the code (QR spec minimum). */
export const MARGEN_QR = 4;

/**
 * Module matrix of `texto` as one SVG path (a 1×1 square per dark module),
 * in a square viewBox of `lado` units that already includes the quiet zone.
 */
export function datosQr(texto: string): { lado: number; ruta: string } {
  const { modules } = QRCode.create(texto, { errorCorrectionLevel: "M" });
  const n = modules.size;
  const segmentos: string[] = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (modules.get(y, x)) segmentos.push(`M${x + MARGEN_QR} ${y + MARGEN_QR}h1v1h-1z`);
    }
  }
  return { lado: n + 2 * MARGEN_QR, ruta: segmentos.join("") };
}
