import { getFunctionName } from "convex/server";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const datos: Record<string, unknown> = {
  "llamadores:dispositivos": [],
  "llamadores:remotos": [],
  "salon:mesas": [{ _id: "m1", numero: 1, activa: true }],
};

vi.mock("convex/react", () => ({
  useQuery: (ref: Parameters<typeof getFunctionName>[0]) => datos[getFunctionName(ref)],
  useMutation: () => async () => null,
}));

import { LlamadorFisico, PanelControl } from "./llamador-fisico";

const remoto = { _id: "r1", nombre: "Control barra", tableId: "m1", mesaNumero: 1, activo: true, botones: [{ _id: "b1", boton: "A", codigo: "3182D4", motivo: "pedir_cuenta" }] };
const panel = (r?: unknown) =>
  renderToStaticMarkup(<PanelControl remoto={r as never} mesas={datos["salon:mesas"] as never} alCerrar={() => {}} />);

describe("alta de control en el panel (S6)", () => {
  it("el alta está detrás de un botón", () => {
    const html = renderToStaticMarkup(<LlamadorFisico />);
    expect(html).toContain("Agregar control");
    expect(html).not.toContain("Nombre identificatorio");
  });

  it("la acción principal es Emparejar y la carga manual queda como alternativa", () => {
    const html = panel();
    expect(html).toContain(">Emparejar<");
    expect(html).toContain("Cargar códigos a mano");
    expect(html).not.toContain("Código RF (6 caracteres hex)");
  });

  it("lista los controles registrados y al abrir uno muestra sus botones", () => {
    datos["llamadores:remotos"] = [remoto];
    expect(renderToStaticMarkup(<LlamadorFisico />)).toContain("Control barra · Mesa 1");
    const html = panel(remoto);
    expect(html).toContain('value="3182D4"');
    expect(html).toContain('<option value="pedir_cuenta" selected="">Pedir la cuenta</option>');
    expect(html).toContain("Volver a emparejar");
    datos["llamadores:remotos"] = [];
  });
});
