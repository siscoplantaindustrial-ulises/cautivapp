import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/bars/la-cautiva/copy";
import { PantallaCocina } from "./pantalla-cocina";

const item = (_id: string, nombre: string) => ({
  _id,
  nombre,
  cantidad: 1,
  variantes: [],
  notas: null,
  estadoPreparacion: "pendiente",
  anulado: false,
  motivoAnulacion: null,
  agregado: false,
  creadoEn: 0,
  libre: null,
});
const pedido = (_id: string, sessionId: string | null, mesa: number | null, nombre: string) => ({
  _id,
  canal: sessionId ? "mesa" : "takeaway",
  estado: "pendiente",
  creadoEn: 0,
  mesa,
  sessionId,
  cliente: sessionId ? null : "Ana",
  items: [item(`i-${_id}`, nombre)],
});

vi.mock("convex/react", () => ({
  useMutation: () => async () => null,
  useQuery: () => ({
    sectores: [],
    demoraMinutos: 20,
    pedidos: [
      pedido("a", "s1", 5, "Milanesa"),
      pedido("b", "s2", 8, "Pizza"),
      pedido("c", "s1", 5, "Flan"),
      pedido("d", null, null, "Lomito"),
    ],
  }),
}));

describe("PantallaCocina", () => {
  const html = renderToStaticMarkup(<PantallaCocina textos={copy.cocina} copy={copy} />);
  const tarjetas = html.split('<li data-clima="dia"').slice(1);

  it("muestra una sola tarjeta por mesa, con todas sus comandas en lista", () => {
    expect(tarjetas).toHaveLength(3);
    expect(tarjetas[0]).toContain("Mesa 5");
    expect(tarjetas[0]).toContain("2 comandas");
    expect(tarjetas[0].indexOf("Milanesa")).toBeGreaterThan(-1);
    expect(tarjetas[0].indexOf("Flan")).toBeGreaterThan(tarjetas[0].indexOf("Milanesa"));
    expect(tarjetas[0]).not.toContain("Pizza");
  });
  it("cada comanda conserva sus propias acciones", () => {
    expect(tarjetas[0].match(/Todo listo/g)).toHaveLength(2);
    expect(tarjetas[1].match(/Todo listo/g)).toHaveLength(1);
  });
  it("el take away sigue con su tarjeta propia", () => {
    expect(tarjetas[2]).toContain("Ana");
    expect(tarjetas[2]).not.toContain("comandas");
  });
});
