import { describe, expect, it } from "vitest";
import {
  accionesDe,
  agregarFranja,
  convertirFormulario,
  descripcionFranja,
  etiquetaRetiro,
  franjasDelDia,
  quitarFranja,
  precioTexto,
  tiempoTranscurrido,
  SECCIONES,
  ORDEN_PESTANAS,
  pestanasVisibles,
  puedeActuar,
  accionesCobro,
} from "./logica";

describe("precioTexto", () => {
  it("los importes son centavos enteros: 180000 son $ 1.800", () => {
    expect(precioTexto(180_000)).toBe("$ 1.800");
    expect(precioTexto(150_050)).toBe("$ 1.500,50");
    expect(precioTexto(0)).toBe("$ 0");
  });
});

describe("tiempoTranscurrido", () => {
  const t0 = 1_000_000_000_000;
  it("recién, minutos y horas", () => {
    expect(tiempoTranscurrido(t0, t0 + 30_000)).toBe("Recién");
    expect(tiempoTranscurrido(t0, t0 + 5 * 60_000)).toBe("hace 5 min");
    expect(tiempoTranscurrido(t0, t0 + 60 * 60_000)).toBe("hace 1 h");
    expect(tiempoTranscurrido(t0, t0 + 65 * 60_000)).toBe("hace 1 h 5 min");
  });
  it("nunca negativo", () => {
    expect(tiempoTranscurrido(t0, t0 - 10 * 60_000)).toBe("Recién");
  });
});

describe("etiquetaRetiro", () => {
  it("lo antes posible", () => {
    expect(etiquetaRetiro({ loAntesPosible: true, retiroEn: 0 }, "America/Argentina/Buenos_Aires")).toBe("Lo antes posible");
  });
  it("franja en la zona del bar", () => {
    // 2024-05-10T23:30:00Z = 20:30 en Buenos Aires
    const en = Date.UTC(2024, 4, 10, 23, 30);
    expect(etiquetaRetiro({ loAntesPosible: false, retiroEn: en }, "America/Argentina/Buenos_Aires")).toBe("20:30");
  });
});

describe("accionesDe", () => {
  it("pendiente: aceptar y rechazar", () => {
    expect(accionesDe({ estado: "pendiente", revision: false }, true)).toEqual(["aceptar", "rechazar"]);
  });
  it("listo: entregar; con revisión, también rechazar", () => {
    expect(accionesDe({ estado: "listo", revision: false }, true)).toEqual(["entregar"]);
    expect(accionesDe({ estado: "listo", revision: true }, true)).toEqual(["entregar", "rechazar"]);
  });
  it("aceptado en revisión: solo rechazar; sin revisión, nada", () => {
    expect(accionesDe({ estado: "aceptado", revision: true }, true)).toEqual(["rechazar"]);
    expect(accionesDe({ estado: "en_preparacion", revision: false }, true)).toEqual([]);
  });
  it("sin permiso no hay acciones", () => {
    expect(accionesDe({ estado: "pendiente", revision: false }, false)).toEqual([]);
  });
});

describe("SECCIONES", () => {
  it("orden y claves", () => {
    expect(SECCIONES.map((s) => s.clave)).toEqual(["pendiente", "aceptado", "en_preparacion", "listo", "revision"]);
    expect(SECCIONES[0].titulo).toBe("Recibidos");
    expect(SECCIONES[4].titulo).toBe("Para revisar");
  });
});

describe("franjas del formulario", () => {
  it("agrega con valores por defecto y quita por posición", () => {
    const a = agregarFranja([], 5);
    expect(a).toEqual([{ dia: 5, desde: "19:00", hasta: "23:00" }]);
    const b = agregarFranja(a, 5);
    expect(b).toHaveLength(2);
    expect(quitarFranja(b, 0)).toEqual([b[1]]);
    expect(quitarFranja(b, 9)).toEqual(b);
  });
  it("agrupa por día conservando el índice global", () => {
    const f = [
      { dia: 1, desde: "10:00", hasta: "12:00" },
      { dia: 2, desde: "10:00", hasta: "12:00" },
      { dia: 1, desde: "19:00", hasta: "23:00" },
    ];
    expect(franjasDelDia(f, 1).map((x) => x.indice)).toEqual([0, 2]);
  });
  it("describe la franja que cruza la medianoche", () => {
    expect(descripcionFranja({ dia: 5, desde: "20:00", hasta: "02:00" })).toBe("termina al día siguiente");
    expect(descripcionFranja({ dia: 5, desde: "20:00", hasta: "23:00" })).toBeNull();
  });
});

describe("convertirFormulario", () => {
  const horario = [{ dia: 5, desde: "20:00", hasta: "02:00" }];
  it("convierte y deja pasar medianoche", () => {
    expect(convertirFormulario({ horario, preparacion: "20", anticipacion: "15" })).toEqual({
      ok: true,
      valor: { horario, preparacionMinutos: 20, anticipacionMinutos: 15 },
    });
  });
  it("rechaza minutos no enteros o fuera de rango", () => {
    for (const m of ["", "abc", "1.5", "0", "241"]) {
      const r = convertirFormulario({ horario, preparacion: m, anticipacion: "20" });
      expect(r.ok).toBe(false);
    }
  });
  it("rechaza franja con desde igual a hasta u hora vacía", () => {
    expect(convertirFormulario({ horario: [{ dia: 1, desde: "10:00", hasta: "10:00" }], preparacion: "20", anticipacion: "20" }).ok).toBe(
      false,
    );
    expect(convertirFormulario({ horario: [{ dia: 1, desde: "", hasta: "10:00" }], preparacion: "20", anticipacion: "20" }).ok).toBe(false);
  });
});

describe("puedeActuar (S7)", () => {
  it("solo con orders.cancel; ver no alcanza", () => {
    expect(puedeActuar(["orders.read"])).toBe(false);
    expect(puedeActuar(["orders.read", "orders.cancel"])).toBe(true);
  });
});

describe("pestanasVisibles (S9)", () => {
  it("orden Listos, Recibidos, Aceptados, En preparación; Para revisar solo si hay", () => {
    expect(ORDEN_PESTANAS).toEqual(["listo", "pendiente", "aceptado", "en_preparacion"]);
    expect(pestanasVisibles({ revision: 0 }).map((s) => s.titulo)).toEqual(["Listos", "Recibidos", "Aceptados", "En preparación"]);
    expect(pestanasVisibles({ revision: 2 }).map((s) => s.clave)).toEqual(["listo", "pendiente", "aceptado", "en_preparacion", "revision"]);
  });
});

describe("accionesCobro (S8)", () => {
  it("online: un solo Entregar", () => {
    expect(accionesCobro(true)).toEqual([{ etiqueta: "Entregar", medio: undefined }]);
  });
  it("no online: dos botones directos", () => {
    expect(accionesCobro(false)).toEqual([
      { etiqueta: "Cobrar efectivo", medio: "efectivo" },
      { etiqueta: "Cobrar transf.", medio: "transferencia" },
    ]);
  });
});
