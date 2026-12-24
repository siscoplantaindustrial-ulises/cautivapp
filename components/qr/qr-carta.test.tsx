import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { copy } from "@/bars/la-cautiva/copy";
import { QrCarta } from "./qr-carta";

describe("QR de la carta", () => {
  const html = renderToStaticMarkup(<QrCarta nombre="Bar de prueba" textos={copy.qr} />);
  const tarjeta = html.slice(html.indexOf("<section"));

  it("la tarjeta impresa solo existe en papel y va completa", () => {
    expect(tarjeta).toMatch(/^<section data-imprimible="true" class="[^"]*\bhidden\b[^"]*\bprint:flex\b/);
    for (const texto of ["Bar de prueba", copy.qr.llamado, copy.qr.instruccion]) expect(tarjeta).toContain(texto);
  });

  it("imprimir y descargar esperan al enlace", () => {
    expect(html.match(/disabled=""/g)).toHaveLength(2);
  });
});
