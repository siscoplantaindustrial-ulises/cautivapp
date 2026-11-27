import { describe, expect, it } from "vitest";
import { agregarFranja, convertirConfig, formDeConfig, quitarFranja, ORDEN_DIAS, type FormConfig } from "./configuracion";

const cfg = {
  franjas: [
    { dia: 4, hora: "21:30", cupo: 40 },
    { dia: 4, hora: "20:00", cupo: 30 },
    { dia: 0, hora: "13:00", cupo: 20 },
  ],
  toleranciaMin: 15,
  ventanaDias: 30,
  limitePorTelefono: 2,
};

const dia = (f: FormConfig, n: number) => f.dias.find((d) => d.dia === n)!;
const porDiaHora = (a: { dia: number; hora: string }, b: { dia: number; hora: string }) => a.dia - b.dia || a.hora.localeCompare(b.hora);

describe("formDeConfig", () => {
  it("siete días, lunes primero, con las franjas ordenadas por hora y todo como texto", () => {
    const f = formDeConfig(cfg);
    expect(ORDEN_DIAS).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(f.dias.map((d) => d.dia)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(dia(f, 4).franjas).toEqual([
      { hora: "20:00", cupo: "30" },
      { hora: "21:30", cupo: "40" },
    ]);
    expect(dia(f, 1).franjas).toEqual([]);
    expect([f.toleranciaMin, f.ventanaDias, f.limitePorTelefono]).toEqual(["15", "30", "2"]);
  });
});

describe("agregarFranja / quitarFranja", () => {
  it("agrega una fila vacía al día y quita por posición, sin tocar el original", () => {
    const f = formDeConfig(cfg);
    expect(dia(agregarFranja(f, 1), 1).franjas).toEqual([{ hora: "", cupo: "" }]);
    expect(dia(f, 1).franjas).toEqual([]);
    expect(dia(quitarFranja(f, 4, 0), 4).franjas).toEqual([{ hora: "21:30", cupo: "40" }]);
    expect(dia(f, 4).franjas).toHaveLength(2);
  });
});

describe("convertirConfig", () => {
  it("ida y vuelta: serializa lo que espera guardarConfiguracion", () => {
    const r = convertirConfig(formDeConfig(cfg));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect([...r.valor.franjas].sort(porDiaHora)).toEqual([...cfg.franjas].sort(porDiaHora));
      expect(r.valor).toMatchObject({ toleranciaMin: 15, ventanaDias: 30, limitePorTelefono: 2 });
    }
  });
  it("sin franjas es válido (ese día no se reserva)", () => {
    expect(convertirConfig(formDeConfig({ ...cfg, franjas: [] })).ok).toBe(true);
  });
  it.each([
    ["hora mal escrita", (f: FormConfig) => void (dia(f, 4).franjas[0].hora = "25:00"), "HH:MM"],
    ["hora vacía", (f: FormConfig) => void (dia(f, 4).franjas[0].hora = ""), "HH:MM"],
    ["cupo cero", (f: FormConfig) => void (dia(f, 4).franjas[0].cupo = "0"), "cupo"],
    ["cupo decimal", (f: FormConfig) => void (dia(f, 4).franjas[0].cupo = "2,5"), "cupo"],
    ["cupo mayor a 1000", (f: FormConfig) => void (dia(f, 4).franjas[0].cupo = "1001"), "cupo"],
    ["hora repetida", (f: FormConfig) => void (dia(f, 4).franjas[1].hora = "20:00"), "repet"],
    ["tolerancia 0", (f: FormConfig) => void (f.toleranciaMin = "0"), "tolerancia"],
    ["tolerancia 241", (f: FormConfig) => void (f.toleranciaMin = "241"), "tolerancia"],
    ["ventana 366", (f: FormConfig) => void (f.ventanaDias = "366"), "ventana"],
    ["límite 21", (f: FormConfig) => void (f.limitePorTelefono = "21"), "límite"],
    ["límite vacío", (f: FormConfig) => void (f.limitePorTelefono = ""), "límite"],
  ])("rechaza %s", (_n, mut, palabra) => {
    const f = formDeConfig(cfg);
    mut(f);
    const r = convertirConfig(f);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.mensaje).toContain(palabra);
  });
});
