import { describe, expect, it, vi } from "vitest";
import { bars } from "@/bars";
import { textosVentaRapida as t } from "@/bars/la-cautiva/textos-venta-rapida";
import { cerrarYMostrar, fechaCorta, nombreArchivo, rangoHorario } from "./listado";

const ZONA = "America/Argentina/Buenos_Aires";
// 2026-03-07 15:05 UTC = 12:05 en Buenos Aires; 2026-03-07 18:30 UTC = 15:30
const abierto = Date.UTC(2026, 2, 7, 15, 5);
const cerrado = Date.UTC(2026, 2, 7, 18, 30);

describe("S8: fechas en la zona horaria del bar", () => {
  it("fecha corta dd/mm/aaaa", () => {
    expect(fechaCorta(cerrado, ZONA)).toBe("07/03/2026");
  });
  it("el nombre del archivo usa la hora real de cierre, no la del dispositivo", () => {
    expect(nombreArchivo(cerrado, ZONA, "csv")).toBe("venta-rapida-2026-03-07_1530.csv");
    expect(nombreArchivo(Date.UTC(2026, 2, 8, 2, 59), ZONA, "pdf")).toBe("venta-rapida-2026-03-07_2359.pdf");
  });
  it("rango horario; si cierra otro día suma la fecha", () => {
    expect(rangoHorario(abierto, cerrado, ZONA, t.listado.rango)).toBe("12:05 a 15:30 h");
    expect(rangoHorario(abierto, Date.UTC(2026, 2, 8, 4, 0), ZONA, t.listado.rango)).toBe("12:05 a 08/03/2026 01:00 h");
  });
});

describe("S4: confirmar → cerrar → mostrar el listado final", () => {
  it("llama a cerrar una vez y muestra el turno devuelto", async () => {
    const cerrar = vi.fn().mockResolvedValue({ turnoId: "t1" });
    const mostrar = vi.fn();
    await cerrarYMostrar(cerrar, mostrar);
    expect(cerrar).toHaveBeenCalledTimes(1);
    expect(mostrar).toHaveBeenCalledWith("t1");
  });
  it("si cerrar falla no muestra nada y propaga el error", async () => {
    const mostrar = vi.fn();
    await expect(cerrarYMostrar(() => Promise.reject(new Error("x")), mostrar)).rejects.toThrow("x");
    expect(mostrar).not.toHaveBeenCalled();
  });
});

describe("T4: nav", () => {
  it("Venta rápida va en lo de todos los días, lejos de Caja", () => {
    const { nav } = bars["la-cautiva"].copy.panel;
    const labels = nav.map((i) => i.label);
    expect(nav.find((i) => i.label === "Venta rápida")?.grupo).toBe("Hoy se trabaja");
    expect(labels.indexOf("Caja")).not.toBe(labels.indexOf("Venta rápida") - 1);
  });
});
