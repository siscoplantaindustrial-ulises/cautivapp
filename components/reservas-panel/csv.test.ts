import { describe, expect, it } from "vitest";
import { construirCsv, neutralizarFormula } from "./csv";

describe("construirCsv (S4)", () => {
  it("empieza con BOM UTF-8, separa con ';' y termina cada fila con CRLF", () => {
    const csv = construirCsv(["Fecha", "Nombre"], [["2026-12-05", "Ana"], ["2026-12-06", "Luis"]]);
    expect(csv).toBe("\uFEFFFecha;Nombre\r\n2026-12-05;Ana\r\n2026-12-06;Luis\r\n");
  });

  it("sin filas deja solo el encabezado", () => {
    expect(construirCsv(["A", "B"], [])).toBe("\uFEFFA;B\r\n");
  });

  it("entrecomilla y duplica comillas en campos con ';', comillas o saltos de línea", () => {
    const csv = construirCsv(["Nombre"], [["Pérez; Ana"], ['Dijo "hola"'], ["línea1\nlínea2"], ["a\rb"]]);
    expect(csv).toBe('\uFEFFNombre\r\n"Pérez; Ana"\r\n"Dijo ""hola"""\r\n"línea1\nlínea2"\r\n"a\rb"\r\n');
  });

  it("conserva tildes y no entrecomilla campos comunes ni comas", () => {
    expect(construirCsv(["x"], [["Ñandú, Pedro"]])).toBe("\uFEFFx\r\nÑandú, Pedro\r\n");
  });

  it("entrecomilla también los encabezados que lo necesiten", () => {
    expect(construirCsv(["A;B"], [])).toBe('\uFEFF"A;B"\r\n');
  });
});

describe("neutralizarFormula (inyección de fórmulas)", () => {
  it.each(["=HYPERLINK(\"http://x\")", "+1+1", "-2+3", "@SUM(A1)", "\t=1", "\r=1"])("antepone ' a %j", (texto) => {
    expect(neutralizarFormula(texto)).toBe(`'${texto}`);
  });

  it("deja igual lo que no empieza con un carácter de fórmula", () => {
    for (const texto of ["Ana", "Ana =1", "O'Brien", "", "1+1", "Ñandú-Pérez"]) expect(neutralizarFormula(texto)).toBe(texto);
  });

  it("el CSV final lleva el apóstrofe y luego el entrecomillado habitual", () => {
    expect(construirCsv(["n"], [[neutralizarFormula('=HYPERLINK("x";"y")')]])).toBe('\uFEFFn\r\n"\'=HYPERLINK(""x"";""y"")"\r\n');
    expect(construirCsv(["n"], [[neutralizarFormula("\r=1")]])).toBe("\uFEFFn\r\n\"'\r=1\"\r\n");
  });
});
