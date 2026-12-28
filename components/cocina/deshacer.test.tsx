import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BarraDeshacer } from "./deshacer";

const html = (deshacer: (() => Promise<unknown>) | null) =>
  renderToStaticMarkup(<BarraDeshacer recientes={[{ id: 1, texto: "1 × Pizza listo · Mesa 5", deshacer }]} alDeshacer={() => {}} />);

describe("barra de deshacer", () => {
  it("dice qué se marcó y ofrece deshacerlo", () => {
    expect(html(async () => null)).toContain("1 × Pizza listo · Mesa 5");
    expect(html(async () => null)).toContain("Deshacer");
  });
  it("si no se pudo deshacer solo informa", () => {
    expect(html(null)).not.toContain("<button");
  });
});
