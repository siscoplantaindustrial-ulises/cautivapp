import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import { MARGEN_QR, datosQr } from "./qr";

describe("datosQr", () => {
  const texto = "https://ejemplo.test/carta";
  const crudo = QRCode.create(texto, { errorCorrectionLevel: "M" });

  it("usa una zona de silencio de 4 módulos", () => {
    expect(MARGEN_QR).toBe(4);
    expect(datosQr(texto).lado).toBe(crudo.modules.size + 2 * MARGEN_QR);
  });

  it("genera un segmento por módulo oscuro, desplazado por la zona de silencio", () => {
    const { ruta } = datosQr(texto);
    const n = crudo.modules.size;
    const esperado: string[] = [];
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (crudo.modules.get(y, x)) esperado.push(`M${x + MARGEN_QR} ${y + MARGEN_QR}h1v1h-1z`);
      }
    }
    expect(esperado.length).toBeGreaterThan(0);
    expect(ruta).toBe(esperado.join(""));
  });

  it("es determinista", () => {
    expect(datosQr(texto)).toEqual(datosQr(texto));
  });

  it("cambia con el texto", () => {
    expect(datosQr(texto).ruta).not.toBe(datosQr(`${texto}/otra`).ruta);
  });
});
