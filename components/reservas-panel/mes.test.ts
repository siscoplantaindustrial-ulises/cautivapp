import { describe, expect, it } from "vitest";
import { laCautiva } from "@/bars/la-cautiva";
import { filasDelCsv, formatearTelefono, grillaDelMes, mesDelBar, moverMes, nombreDeArchivo } from "./mes";

const t = laCautiva.copy.reservasPanel;

describe("moverMes (S5: sin límite)", () => {
  it("avanza y retrocede con cambio de año", () => {
    expect(moverMes("2026-12", 1)).toBe("2027-01");
    expect(moverMes("2026-01", -1)).toBe("2025-12");
    expect(moverMes("2026-05", 0)).toBe("2026-05");
  });

  it("retrocede muchos meses y años sin tope", () => {
    expect(moverMes("2026-12", -12)).toBe("2025-12");
    expect(moverMes("2026-12", -13)).toBe("2025-11");
    expect(moverMes("2026-03", -300)).toBe("2001-03");
    expect(moverMes("2026-03", -2000)).toBe("1859-07");
  });
});

describe("mesDelBar", () => {
  it("usa la zona horaria del bar", () => {
    const ms = Date.parse("2026-12-01T01:00:00Z"); // 30/11 22:00 en Buenos Aires
    expect(mesDelBar(ms, "America/Argentina/Buenos_Aires")).toBe("2026-11");
    expect(mesDelBar(ms, "UTC")).toBe("2026-12");
  });
});

describe("grillaDelMes", () => {
  it("semanas de lunes a domingo con huecos antes y después", () => {
    const g = grillaDelMes("2026-12"); // 1/12/2026 es martes
    expect(g[0]).toEqual([null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
    expect(g.at(-1)).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", null, null, null]);
    expect(g.every((s) => s.length === 7)).toBe(true);
  });

  it("febrero bisiesto tiene 29 días y empezar en lunes no deja huecos", () => {
    const g = grillaDelMes("2024-02"); // 1/2/2024 jueves
    expect(g.flat().filter((d) => d !== null)).toHaveLength(29);
    expect(grillaDelMes("2025-12")[0][0]).toBe("2025-12-01"); // lunes
  });
});

describe("nombreDeArchivo y filasDelCsv", () => {
  it("el archivo lleva el mes", () => {
    expect(nombreDeArchivo("2026-12", t)).toBe("reservas-2026-12.csv");
  });

  it("traduce estado y origen y respeta el orden de columnas", () => {
    const filas = filasDelCsv(
      [{ fecha: "2026-12-05", hora: "21:00", nombre: "Ana", telefono: "+5411", personas: 4, mesas: 1, estado: "no_presentada", origen: "staff" }],
      t,
    );
    expect(filas).toEqual([["2026-12-05", "21:00", "Ana", "+5411", "4", "1", t.agenda.estados.no_presentada, t.mes.origenes.staff]]);
  });

  it("un estado desconocido pasa tal cual", () => {
    const [fila] = filasDelCsv([{ fecha: "f", hora: "h", nombre: "n", telefono: "t", personas: 1, mesas: 1, estado: "rara", origen: "otro" }], t);
    expect(fila.slice(6)).toEqual(["rara", "otro"]);
  });
});

describe("filasDelCsv: texto libre seguro para Excel", () => {
  const fila = (nombre: string, telefono: string) => ({ fecha: "2026-12-05", hora: "21:00", nombre, telefono, personas: 2, mesas: 1, estado: "confirmada", origen: "publico" });

  it.each(["=HYPERLINK(\"http://x\")", "+1+1", "-2+3", "@SUM(A1)", "\t=1"])("el nombre %j sale con apóstrofe delante", (nombre) => {
    expect(filasDelCsv([fila(nombre, "+541112345678")], t)[0][2]).toBe(`'${nombre}`);
  });

  it("un nombre normal queda igual y el teléfono se agrupa para que Excel lo guarde como texto", () => {
    const [f] = filasDelCsv([fila("Ana Pérez", "+541112345678")], t);
    expect(f[2]).toBe("Ana Pérez");
    expect(f[3]).toBe("+54 11 1234-5678");
  });

  it("un teléfono con formato libre y '+' inicial sigue intacto", () => {
    expect(filasDelCsv([fila("Ana", "+54 9 11 1234-5678")], t)[0][3]).toBe("+54 9 11 1234-5678");
  });
});

describe("formatearTelefono (Excel no debe convertirlo en número)", () => {
  it("agrupa +54 y 10 dígitos como '+54 XX XXXX-XXXX'", () => {
    expect(formatearTelefono("+541112345678")).toBe("+54 11 1234-5678");
    expect(formatearTelefono("+542214567890")).toBe("+54 22 1456-7890");
  });

  it("deja igual cualquier otro formato", () => {
    for (const x of ["+54 9 11 1234-5678", "+54111234567", "+5411123456789", "1112345678", "+1 555 123 4567", ""]) expect(formatearTelefono(x)).toBe(x);
  });

  it("nunca produce una fórmula ni empieza con '='", () => {
    expect(formatearTelefono("+541112345678").startsWith("=")).toBe(false);
  });
});

describe("mesDelBar: el mes de la pestaña Mes es el actual del bar", () => {
  it("no depende de la fecha elegida en la agenda y respeta el cambio de mes local", () => {
    const zona = "America/Argentina/Buenos_Aires";
    expect(mesDelBar(Date.parse("2026-12-31T23:30:00-03:00"), zona)).toBe("2026-12");
    expect(mesDelBar(Date.parse("2027-01-01T00:30:00-03:00"), zona)).toBe("2027-01");
  });
});
