import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SelectorDueno } from "./acciones-comensal";

const html = (dueno: "mio" | "mesa" | "otros", deshabilitado = false) => renderToStaticMarkup(<SelectorDueno dueno={dueno} deshabilitado={deshabilitado} alElegir={() => {}} />);
const boton = (h: string, texto: string) => h.match(new RegExp(`<button[^>]*>(?:(?!</button>).)*${texto}</button>`))?.[0] ?? "";

describe("S3: selector Es mío / Es de la mesa", () => {
  it("de la mesa: «Es de la mesa» presionado y «Es mío» no", () => {
    const h = html("mesa");
    expect(boton(h, "Es de la mesa")).toContain('aria-pressed="true"');
    expect(boton(h, "Es mío")).toContain('aria-pressed="false"');
  });
  it("mío: «Es mío» presionado y «Es de la mesa» no", () => {
    const h = html("mio");
    expect(boton(h, "Es mío")).toContain('aria-pressed="true"');
    expect(boton(h, "Es de la mesa")).toContain('aria-pressed="false"');
  });
  it("solo de otros: ninguno presionado y no hay nada que soltar", () => {
    const h = html("otros");
    expect(h).not.toContain('aria-pressed="true"');
    expect(boton(h, "Es de la mesa")).toContain('disabled=""');
    expect(boton(h, "Es mío")).not.toContain('disabled=""');
  });
  it("ocupado: ambos deshabilitados", () => {
    const h = html("mio", true);
    expect(boton(h, "Es mío")).toContain('disabled=""');
    expect(boton(h, "Es de la mesa")).toContain('disabled=""');
  });
});
