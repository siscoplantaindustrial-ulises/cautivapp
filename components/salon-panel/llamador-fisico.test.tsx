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

import { LlamadorFisico } from "./llamador-fisico";

describe("alta de control en el panel (S6)", () => {
  it("la acción principal es Emparejar y la carga manual queda como alternativa", () => {
    const html = renderToStaticMarkup(<LlamadorFisico />);
    expect(html).toContain("Agregar control");
    expect(html).toContain(">Emparejar<");
    expect(html).toContain("Cargar códigos a mano");
    expect(html).not.toContain("Código RF (6 caracteres hex)");
  });

  it("sigue mostrando los controles registrados con sus botones", () => {
    datos["llamadores:remotos"] = [{ _id: "r1", nombre: "Control barra", tableId: "m1", mesaNumero: 1, activo: true, botones: [{ _id: "b1", boton: "A", codigo: "3182D4", motivo: "pedir_cuenta" }] }];
    const html = renderToStaticMarkup(<LlamadorFisico />);
    expect(html).toContain("Control barra · Mesa 1");
    expect(html).toContain("A · 3182D4");
    expect(html).toContain("Pedir la cuenta");
    datos["llamadores:remotos"] = [];
  });
});
