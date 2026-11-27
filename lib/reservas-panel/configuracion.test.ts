import { describe, expect, it } from "vitest";
import { convertirConfig, formDeConfig, type FormConfig } from "./configuracion";

const cfg = { desde: "20:00", hasta: "22:00", cupo: 40, toleranciaMin: 15, ventanaDias: 30, limitePorTelefono: 2 };

describe("formDeConfig", () => {
  it("una sola ventana nocturna y los ajustes, todo como texto", () => {
    expect(formDeConfig(cfg)).toEqual({ desde: "20:00", hasta: "22:00", cupo: "40", toleranciaMin: "15", ventanaDias: "30", limitePorTelefono: "2" });
  });
});

describe("convertirConfig", () => {
  it("ida y vuelta: serializa lo que espera guardarConfiguracion", () => {
    expect(convertirConfig(formDeConfig(cfg))).toEqual({ ok: true, valor: cfg });
  });
  it("tolera espacios alrededor", () => {
    const f = { ...formDeConfig(cfg), desde: " 19:30 ", cupo: " 25 " };
    expect(convertirConfig(f)).toEqual({ ok: true, valor: { ...cfg, desde: "19:30", cupo: 25 } });
  });
  it("acepta los extremos: de 00:00 a 23:59 y cupo 1 o 1000", () => {
    expect(convertirConfig({ ...formDeConfig(cfg), desde: "00:00", hasta: "23:59", cupo: "1" }).ok).toBe(true);
    expect(convertirConfig({ ...formDeConfig(cfg), cupo: "1000" }).ok).toBe(true);
  });
  it.each([
    ["desde mal escrito", { desde: "25:00" }, "HH:MM"],
    ["desde vacío", { desde: "" }, "HH:MM"],
    ["hasta sin ceros", { hasta: "9:00" }, "HH:MM"],
    ["desde igual a hasta", { desde: "22:00", hasta: "22:00" }, "anterior"],
    ["desde posterior a hasta", { desde: "23:00", hasta: "21:00" }, "anterior"],
    ["cupo cero", { cupo: "0" }, "cupo"],
    ["cupo decimal", { cupo: "2,5" }, "cupo"],
    ["cupo vacío", { cupo: "" }, "cupo"],
    ["cupo mayor a 1000", { cupo: "1001" }, "cupo"],
    ["tolerancia 0", { toleranciaMin: "0" }, "tolerancia"],
    ["tolerancia 241", { toleranciaMin: "241" }, "tolerancia"],
    ["ventana 366", { ventanaDias: "366" }, "ventana"],
    ["límite 21", { limitePorTelefono: "21" }, "límite"],
    ["límite vacío", { limitePorTelefono: "" }, "límite"],
  ] as [string, Partial<FormConfig>, string][])("rechaza %s", (_n, cambio, palabra) => {
    const r = convertirConfig({ ...formDeConfig(cfg), ...cambio });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.mensaje).toContain(palabra);
  });
});
