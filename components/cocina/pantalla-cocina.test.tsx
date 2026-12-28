import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/bars/la-cautiva/copy";
import { AccesoProvider } from "@/components/acceso/contexto";
import { PantallaCocina } from "./pantalla-cocina";

const item = (_id: string, nombre: string) => ({
  _id,
  productId: `p-${_id}`,
  agotado: nombre === "Flan",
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
  tomadaEn: null,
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
  it("cada plato entero es el botón de «Listo»", () => {
    expect(html.match(/Marcar listo:/g)).toHaveLength(4);
  });
  it("«Se terminó» es solo para quien tiene el permiso, y avisa lo que ya no se ofrece", () => {
    expect(html).not.toContain(">Se terminó<");
    const conPermiso = renderToStaticMarkup(
      <AccesoProvider valor={{ nombre: "n", email: "", rolNombre: null, permisos: ["products.availability"] }}>
        <PantallaCocina textos={copy.cocina} copy={copy} />
      </AccesoProvider>,
    );
    expect(conPermiso.match(/>Se terminó</g)).toHaveLength(3);
    expect(conPermiso).toContain("Ya no se ofrece");
  });
  it("el take away sigue con su tarjeta propia", () => {
    expect(tarjetas[2]).toContain("Ana");
    expect(tarjetas[2]).not.toContain("comandas");
  });
});
