import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LineaPedido, SelectorPedido } from "./acciones-comensal";

const personas = [
  { id: "p1", nombre: "Ana" },
  { id: "p2", nombre: "Beto" },
];
const html = (personaIds: string[], deshabilitado = false) =>
  renderToStaticMarkup(<SelectorPedido item="Pizza" personas={personas} personaIds={personaIds} deshabilitado={deshabilitado} alElegir={() => {}} />);
const boton = (h: string, texto: string) => h.match(new RegExp(`<button[^>]*>(?:(?!</button>).)*${texto}(?:(?!</button>).)*</button>`))?.[0] ?? "";

describe("L16: «· pidió …» junto al ítem de «Pedidos»", () => {
  const linea = (pidio?: string) => renderToStaticMarkup(<LineaPedido cantidad={1} nombre="Gaseosa" opciones={[]} pidio={pidio} />);
  it("con quien lo pidió: «1 × Gaseosa · pidió Ana», en texto atenuado", () => {
    const h = linea("Ana");
    expect(h.replace(/<[^>]+>/g, "")).toContain("1 × Gaseosa · pidió Ana");
    expect(h).toContain("text-text-muted");
  });
  it("sin quien lo pidió (ítem viejo o sin nombre): no agrega nada", () => {
    const h = linea();
    expect(h.replace(/<[^>]+>/g, "")).toBe("1 × Gaseosa");
    expect(h).not.toContain("pidió");
  });
});

describe("S2 S3: selector de «Pedidos» de cada ítem", () => {
  it("sin nombres elegidos: «De todos» presionado y los nombres no", () => {
    const h = html([]);
    expect(boton(h, "De todos")).toContain('aria-pressed="true"');
    expect(boton(h, "Ana")).toContain('aria-pressed="false"');
    expect(boton(h, "Beto")).toContain('aria-pressed="false"');
  });
  it("con varios nombres: esos presionados y «De todos» no", () => {
    const h = html(["p1", "p2"]);
    expect(boton(h, "De todos")).toContain('aria-pressed="false"');
    expect(boton(h, "Ana")).toContain('aria-pressed="true"');
    expect(boton(h, "Beto")).toContain('aria-pressed="true"');
  });
  it("el grupo dice de qué ítem se trata y «De la mesa» ya no existe", () => {
    const h = html([]);
    expect(h).toContain('aria-label="¿Quién pidió Pizza?"');
    expect(h).not.toContain("De la mesa");
  });
  it("ocupado: todo deshabilitado", () => {
    expect(html(["p1"], true).match(/disabled=""/g)).toHaveLength(3);
  });
});
