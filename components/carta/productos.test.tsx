import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { copy } from "@/bars/la-cautiva/copy";
import { Productos } from "./productos";
import type { Producto } from "./tipos";

vi.mock("convex/react", () => ({ useMutation: () => async () => null }));

const plato = (disponible: boolean) =>
  ({ _id: "p1", nombre: "Milanesa", precio: 1250000, version: 1, activo: true, disponible, hastaNuevoAviso: false, agotadoHasta: disponible ? null : 0, etiquetas: [], sectores: ["s"], categoryId: "c", fotoUrl: null }) as unknown as Producto;
const html = (o: { disponible?: boolean; puedeEditar?: boolean; puedeDisponibilidad?: boolean }) =>
  renderToStaticMarkup(
    <Productos
      titulo="Platos"
      productos={[plato(o.disponible ?? true)]}
      vacio=""
      acciones={null}
      categorias={[]}
      sectores={[]}
      copy={copy}
      zonaHoraria="America/Argentina/Buenos_Aires"
      puedeEditar={o.puedeEditar ?? true}
      puedeDisponibilidad={o.puedeDisponibilidad ?? true}
      onAbrir={() => {}}
    />,
  );

describe("fila de la carta", () => {
  it("el interruptor dice si el plato se ofrece", () => {
    expect(html({})).toMatch(/role="switch" aria-checked="true" aria-label="Milanesa: Disponible"/);
    expect(html({ disponible: false })).toMatch(/role="switch" aria-checked="false" aria-label="Milanesa: Agotado hasta/);
  });
  it("el precio se toca para cambiarlo y «Editar» está a la vista", () => {
    const h = html({});
    expect(h).toContain('aria-label="$ 12.500: cambiar el precio de Milanesa"');
    expect(h).toContain(">Editar</span>");
  });
  it("sin permisos solo se lee", () => {
    const h = html({ puedeEditar: false, puedeDisponibilidad: false });
    expect(h).not.toContain('role="switch"');
    expect(h).not.toContain("cambiar el precio");
    expect(h).not.toContain(">Editar</span>");
    expect(h).toContain("$ 12.500");
  });
});
