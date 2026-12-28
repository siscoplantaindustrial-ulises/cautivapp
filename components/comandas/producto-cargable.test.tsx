import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { copy } from "@/bars/la-cautiva/copy";
import { ProductoCargable } from "./producto-cargable";

const p = { _id: "p1", nombre: "Fernet Jarra", precio: 1400000, disponible: true };
const hint = "2x1: la 2.ª sale gratis";
const html = (dosPorUno: boolean) =>
  renderToStaticMarkup(<ProductoCargable producto={p} avisoDosPorUno={dosPorUno ? copy.comensal.hoy.promos.dosPorUno : null} alElegir={() => {}} />);

describe("«Se terminó» desde la mesa", () => {
  const agotando = (disponible: boolean) =>
    renderToStaticMarkup(<ProductoCargable producto={{ ...p, disponible }} avisoDosPorUno={null} agotando alElegir={() => {}} />);
  it("un producto se puede marcar como terminado o volver a ofrecer", () => {
    expect(agotando(true)).toContain("Se terminó");
    expect(agotando(false)).toContain("Volver a ofrecer");
    expect(agotando(false)).not.toContain('disabled=""');
  });
  it("al cargar, uno agotado sigue sin poder elegirse", () => {
    expect(renderToStaticMarkup(<ProductoCargable producto={{ ...p, disponible: false }} avisoDosPorUno={null} alElegir={() => {}} />)).toContain('disabled=""');
  });
});

describe("S4: aviso 2x1 al cargar en la comanda", () => {
  it("el texto del aviso es el del dueño", () => {
    expect(copy.comensal.hoy.promos.dosPorUno).toBe(hint);
  });
  it("un producto con 2x1 activo muestra el aviso junto al nombre y el precio", () => {
    const h = html(true);
    expect(h).toContain(hint);
    expect(h).toContain("Fernet Jarra");
  });
  it("un producto sin 2x1 no muestra el aviso", () => {
    expect(html(false)).not.toContain("2x1");
  });
});
