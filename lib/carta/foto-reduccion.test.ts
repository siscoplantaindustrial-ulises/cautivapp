import { describe, expect, it } from "vitest";
import { LADO_MAX_FOTO, decidirSalida, dimensionesObjetivo, elegirFormato, fondoParaFormato } from "./foto";

describe("dimensionesObjetivo", () => {
  it("apaisada: el lado largo queda en 1280", () => {
    expect(dimensionesObjetivo(4000, 3000)).toEqual({ ancho: 1280, alto: 960, cambia: true });
  });
  it("vertical", () => {
    expect(dimensionesObjetivo(3000, 4000)).toEqual({ ancho: 960, alto: 1280, cambia: true });
  });
  it("cuadrada", () => {
    expect(dimensionesObjetivo(2000, 2000)).toEqual({ ancho: 1280, alto: 1280, cambia: true });
  });
  it("chica: no se agranda", () => {
    expect(dimensionesObjetivo(800, 600)).toEqual({ ancho: 800, alto: 600, cambia: false });
  });
  it("justo 1280 no cambia", () => {
    expect(LADO_MAX_FOTO).toBe(1280);
    expect(dimensionesObjetivo(1280, 720)).toEqual({ ancho: 1280, alto: 720, cambia: false });
    expect(dimensionesObjetivo(1281, 720).cambia).toBe(true);
  });
  it("nunca da 0 px", () => {
    expect(dimensionesObjetivo(10000, 1)).toEqual({ ancho: 1280, alto: 1, cambia: true });
  });
});

describe("elegirFormato", () => {
  it("webp si el navegador lo codifica", () => expect(elegirFormato("image/webp")).toBe("ok"));
  it("si devolvió otro tipo (Safari viejo) hay que reintentar en JPEG", () => {
    expect(elegirFormato("image/png")).toBe("reintentar-jpeg");
    expect(elegirFormato("")).toBe("reintentar-jpeg");
  });
});

describe("decidirSalida", () => {
  const MB1 = 1024 * 1024;
  it("original si ya entra en dimensiones, en tamaño y el resultado no es menor", () => {
    expect(decidirSalida({ cambiaDimensiones: false, tamanoOriginal: 100, tamanoNuevo: 120 })).toBe("original");
    expect(decidirSalida({ cambiaDimensiones: false, tamanoOriginal: 100, tamanoNuevo: 100 })).toBe("original");
  });
  it("nuevo si es más chico aunque no cambien las dimensiones", () => {
    expect(decidirSalida({ cambiaDimensiones: false, tamanoOriginal: 500, tamanoNuevo: 100 })).toBe("nuevo");
  });
  it("nuevo si cambian las dimensiones", () => {
    expect(decidirSalida({ cambiaDimensiones: true, tamanoOriginal: 100, tamanoNuevo: 200 })).toBe("nuevo");
  });
  it("nuevo si el original supera el tope del servidor", () => {
    expect(decidirSalida({ cambiaDimensiones: false, tamanoOriginal: MB1 + 1, tamanoNuevo: MB1 + 5 })).toBe("nuevo");
  });
});

describe("fondoParaFormato", () => {
  it("JPEG lleva fondo blanco; WebP conserva la transparencia", () => {
    expect(fondoParaFormato("image/jpeg")).toBe("white");
    expect(fondoParaFormato("image/webp")).toBeNull();
  });
});
