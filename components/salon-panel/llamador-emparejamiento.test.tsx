import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MOTIVOS_POR_DEFECTO, segundosRestantes, VistaEmparejamiento } from "./llamador-emparejamiento";

describe("emparejamiento guiado del llamador (S6)", () => {
  it("resalta el botón actual y muestra los códigos capturados", () => {
    const html = renderToStaticMarkup(
      <VistaEmparejamiento capturas={[{ boton: "A", codigo: "3182D4" }]} siguienteBoton="B" segundos={95} aviso={null} expirado={false} />,
    );
    expect(html).toContain("3182D4");
    expect(html).toContain("Presioná B");
    expect(html).not.toContain("Presioná A");
    expect(html).toContain('aria-current="step"');
    expect(html).toContain("1:35");
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("Botón A capturado. Presioná B");
  });

  it("al inicio pide A", () => {
    const html = renderToStaticMarkup(<VistaEmparejamiento capturas={[]} siguienteBoton="A" segundos={120} aviso={null} expirado={false} />);
    expect(html).toContain("Presioná A");
    expect(html).toContain("2:00");
  });

  it("muestra el aviso del backend (S7)", () => {
    const html = renderToStaticMarkup(
      <VistaEmparejamiento capturas={[]} siguienteBoton="A" segundos={50} aviso="Ese botón ya es del control Barra" expirado={false} />,
    );
    expect(html).toContain("Ese botón ya es del control Barra");
  });

  it("al expirar dice que se terminó el tiempo y no resalta ningún paso", () => {
    const html = renderToStaticMarkup(<VistaEmparejamiento capturas={[{ boton: "A", codigo: "3182D4" }]} siguienteBoton="B" segundos={0} aviso={null} expirado />);
    expect(html).toContain("Se terminó el tiempo");
    expect(html).not.toContain("Presioná B");
    expect(html).not.toContain("aria-current");
  });

  it("con los cuatro capturados no queda ningún paso pendiente", () => {
    const capturas = (["A", "B", "C", "D"] as const).map((boton, i) => ({ boton, codigo: `3182D${i}` }));
    const html = renderToStaticMarkup(<VistaEmparejamiento capturas={capturas} siguienteBoton={null} segundos={30} aviso={null} expirado={false} />);
    expect(html).not.toContain("pendiente");
    expect(html).toContain("Los cuatro botones están capturados");
  });

  it("cuenta regresiva desde expiraEn sin bajar de cero; motivos por defecto A-D", () => {
    expect(segundosRestantes(10_000, 8_500)).toBe(2);
    expect(segundosRestantes(10_000, 10_000)).toBe(0);
    expect(segundosRestantes(10_000, 12_000)).toBe(0);
    expect(MOTIVOS_POR_DEFECTO).toEqual({ A: "pedir_cuenta", B: "quiero_pedir", C: "necesito_algo", D: "otro" });
  });
});
