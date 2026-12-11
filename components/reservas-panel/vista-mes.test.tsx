import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { laCautiva } from "@/bars/la-cautiva";
import { VistaMes } from "./vista-mes";

const t = laCautiva.copy.reservasPanel;
const noop = () => {};
const datos = {
  mes: "2026-12",
  totales: { mesas: 7, personas: 25, llegaron: 3, noSePresentaron: 1, canceladas: 2 },
  dias: [
    { fecha: "2026-12-05", mesas: 3, personas: 10 },
    { fecha: "2026-12-06", mesas: 1, personas: 2 },
  ],
};
const render = (over: Partial<Parameters<typeof VistaMes>[0]> = {}) =>
  renderToStaticMarkup(
    <VistaMes mes="2026-12" datos={datos} t={t} onMes={noop} onDia={noop} onExportar={noop} exportando={false} error={null} {...over} />,
  );

describe("vista del mes (S2, S3)", () => {
  it("muestra el mes y las mesas de cada día con reservas", () => {
    const html = render();
    expect(html).toContain("Diciembre 2026");
    expect(html).toContain('aria-label="5 de diciembre: 3 mesas"');
    expect(html).toContain('aria-label="6 de diciembre: 1 mesa"');
    expect(html).toContain('aria-label="7 de diciembre: sin reservas"');
  });

  it("muestra los totales con las etiquetas del dueño", () => {
    const html = render();
    for (const [etiqueta, valor] of [["Mesas reservadas", 7], ["Personas", 25], ["Llegaron", 3], ["No se presentaron", 1], ["Canceladas", 2]] as const) {
      expect(html).toMatch(new RegExp(`${etiqueta}</dt><dd[^>]*>${valor}</dd>`));
    }
  });

  it("mes vacío: lo dice y los totales quedan en cero", () => {
    const html = render({ datos: { mes: "2026-11", totales: { mesas: 0, personas: 0, llegaron: 0, noSePresentaron: 0, canceladas: 0 }, dias: [] }, mes: "2026-11" });
    expect(html).toContain("No hay reservas en este mes.");
    expect(html).toMatch(/Mesas reservadas<\/dt><dd[^>]*>0<\/dd>/);
  });

  it("cargando: avisa y no muestra totales", () => {
    const html = render({ datos: undefined });
    expect(html).toContain('role="status"');
    expect(html).toContain("Cargando…");
    expect(html).not.toContain("Mesas reservadas");
  });

  it("ofrece mes anterior, siguiente y el botón de exportar", () => {
    const html = render();
    expect(html).toContain('aria-label="Mes anterior"');
    expect(html).toContain('aria-label="Mes siguiente"');
    expect(html).toContain("Exportar el mes a CSV/Excel");
  });

  it("exportando deshabilita el botón y muestra el error de exportación", () => {
    expect(render({ exportando: true })).toContain("Preparando el archivo…");
    expect(render({ exportando: true })).toMatch(/<button[^>]*disabled[^>]*>Preparando/);
    const html = render({ error: t.mes.errorExportar });
    expect(html).toContain('role="alert"');
    expect(html).toContain(t.mes.errorExportar);
  });
});
