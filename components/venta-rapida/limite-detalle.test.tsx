import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { textosVentaRapida as t } from "@/bars/la-cautiva/textos-venta-rapida";
import { ErrorDetalle, LimiteDetalle } from "./limite-detalle";

type Props = Record<string, unknown> & { children?: ReactNode };

describe("T4: el detalle que falla no llega al error boundary de la ruta", () => {
  it("el límite pasa a estado de fallo cuando la query lanza", () => {
    expect(LimiteDetalle.getDerivedStateFromError()).toEqual({ fallo: true });
  });
  it("sin fallo muestra el contenido; con fallo, el error y Volver", () => {
    const ok = new LimiteDetalle({ t, etiquetaVolver: "Volver", onVolver: () => {}, children: <p>listado</p> });
    expect(renderToStaticMarkup(ok.render() as ReactElement)).toBe("<p>listado</p>");
    const mal = new LimiteDetalle({ t, etiquetaVolver: "Volver", onVolver: () => {}, children: <p>listado</p> });
    mal.state = { fallo: true };
    const html = renderToStaticMarkup(mal.render() as ReactElement);
    expect(html).toContain('role="alert"');
    expect(html).toContain(t.listado.errorDetalle);
    expect(html).not.toContain("listado</p>");
  });
  it("Volver llama a onVolver", () => {
    const onVolver = vi.fn();
    const el = ErrorDetalle({ t, etiquetaVolver: "Volver", onVolver }) as ReactElement<Props>;
    const b = (el.props.children as ReactElement<Props>[]).find((c) => isValidElement(c) && c.type === "button")!;
    (b.props.onClick as () => void)();
    expect(onVolver).toHaveBeenCalledTimes(1);
  });
});
