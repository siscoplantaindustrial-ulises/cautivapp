import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import {
  VENTANA_POR_DEFECTO,
  convertirReservaPublica,
  enVentanaHoraria,
  esSinCupo,
  etiquetaEstado,
  mensajeDeReserva,
  personasDeTexto,
  rangoDeFechas,
  rotuloFecha,
  rutaReserva,
  textoEnlace,
  urlReserva,
  type FormReservaPublica,
} from "./reservar";

const ZONA = "America/Argentina/Buenos_Aires";
const AHORA = Date.parse("2026-11-19T12:00:00-03:00");
const rango = rangoDeFechas(AHORA, ZONA, 30);
const VENTANA = { desde: "20:00", hasta: "22:00" };
const base: FormReservaPublica = { fecha: "2026-11-20", hora: "20:00", personas: "4", nombre: " Ana  Pérez ", telefono: "11 5555-1234", observaciones: "" };

describe("rangoDeFechas", () => {
  it("va de hoy (día del bar) hasta hoy + ventana", () => {
    expect(rango).toEqual({ min: "2026-11-19", max: "2026-12-19" });
  });
  it("usa la hora del bar, no la UTC: 01:00 UTC todavía es el día anterior en Buenos Aires", () => {
    expect(rangoDeFechas(Date.parse("2026-11-20T01:00:00Z"), ZONA, 1)).toEqual({ min: "2026-11-19", max: "2026-11-20" });
  });
  it("la ventana por defecto es 30 días", () => {
    expect(VENTANA_POR_DEFECTO).toBe(30);
    expect(rangoDeFechas(AHORA, ZONA)).toEqual(rango);
  });
});

describe("enVentanaHoraria", () => {
  it("cualquier minuto de desde a hasta, los dos incluidos", () => {
    for (const h of ["20:00", "20:01", "21:37", "21:59", "22:00"]) expect(enVentanaHoraria(h, VENTANA)).toBe(true);
    for (const h of ["19:59", "22:01", "00:00", "23:59", "", "9:00", "25:00"]) expect(enVentanaHoraria(h, VENTANA)).toBe(false);
  });
});

describe("convertirReservaPublica", () => {
  it("arma lo que espera reservas:crear: nombre normalizado, sin observaciones vacías", () => {
    expect(convertirReservaPublica(base, rango, VENTANA)).toEqual({
      ok: true,
      valor: { fecha: "2026-11-20", hora: "20:00", personas: 4, nombre: "Ana Pérez", telefono: "11 5555-1234" },
    });
    expect(convertirReservaPublica({ ...base, observaciones: " sin gluten " }, rango, VENTANA)).toMatchObject({
      ok: true,
      valor: { observaciones: "sin gluten" },
    });
  });
  it.each([
    [{ fecha: "" }, "Elegí una fecha."],
    [{ fecha: "2026-11-18" }, "Elegí una fecha desde hoy hasta el 2026-12-19."],
    [{ fecha: "2026-12-20" }, "Elegí una fecha desde hoy hasta el 2026-12-19."],
    [{ hora: "" }, "Elegí la hora de la reserva."],
    [{ hora: "19:59" }, "Solo se puede reservar entre 20:00 y 22:00, ni antes ni después."],
    [{ hora: "22:01" }, "Solo se puede reservar entre 20:00 y 22:00, ni antes ni después."],
    [{ hora: "9:00" }, "Elegí una hora válida (HH:MM)."],
    [{ personas: "0" }, "Las reservas son para 1 a 40 personas."],
    [{ personas: "41" }, "Las reservas son para 1 a 40 personas."],
    [{ personas: "2,5" }, "Las reservas son para 1 a 40 personas."],
    [{ personas: "" }, "Las reservas son para 1 a 40 personas."],
    [{ nombre: "A" }, "Ingresá un nombre de 2 a 60 caracteres."],
    [{ nombre: "x".repeat(61) }, "Ingresá un nombre de 2 a 60 caracteres."],
    [{ telefono: "  " }, "Ingresá tu teléfono."],
    [{ telefono: "123" }, "Ingresá un teléfono válido, con código de área."],
    [{ telefono: "abc def ghi jk" }, "Ingresá un teléfono válido, con código de área."],
    [{ observaciones: "x".repeat(301) }, "Las observaciones admiten hasta 300 caracteres."],
  ])("rechaza %j con su mensaje en español", (over, mensaje) => {
    expect(convertirReservaPublica({ ...base, ...over }, rango, VENTANA)).toEqual({ ok: false, mensaje });
  });
  it("acepta los dos extremos y un minuto cualquiera de la ventana; sin ventana cargada deja decidir al servidor", () => {
    for (const hora of ["20:00", "21:37", "22:00"]) expect(convertirReservaPublica({ ...base, hora }, rango, VENTANA).ok).toBe(true);
    expect(convertirReservaPublica({ ...base, hora: "23:00" }, rango, null).ok).toBe(true);
    expect(convertirReservaPublica({ ...base, hora: "" }, rango, null)).toEqual({ ok: false, mensaje: "Elegí la hora de la reserva." });
  });
  it("acepta el primer y el último día de la ventana", () => {
    expect(convertirReservaPublica({ ...base, fecha: "2026-11-19" }, rango, VENTANA).ok).toBe(true);
    expect(convertirReservaPublica({ ...base, fecha: "2026-12-19" }, rango, VENTANA).ok).toBe(true);
  });
});

describe("personasDeTexto", () => {
  it("un entero de 1 a 40 es la cantidad para consultar si entra; cualquier otra cosa, null", () => {
    expect(personasDeTexto(" 4 ")).toBe(4);
    expect(personasDeTexto("1")).toBe(1);
    expect(personasDeTexto("40")).toBe(40);
    for (const t of ["", "0", "41", "2,5", "abc", "-1"]) expect(personasDeTexto(t)).toBeNull();
  });
});

describe("errores del servidor", () => {
  const sinCupo = new ConvexError({ code: "CONFLICT", message: "No hay lugar", alternativas: [{ fecha: "2026-11-20" }] });
  it("esSinCupo solo para el conflicto que trae alternativas (aunque estén vacías)", () => {
    expect(esSinCupo(sinCupo)).toBe(true);
    expect(esSinCupo(new ConvexError({ code: "CONFLICT", message: "m", alternativas: [] }))).toBe(true);
    expect(esSinCupo(new ConvexError({ code: "CONFLICT", message: "Ya tenés 2 reservas activas" }))).toBe(false);
    expect(esSinCupo(new Error("x"))).toBe(false);
  });
  it("mensajeDeReserva muestra el mensaje del servidor y nada interno", () => {
    expect(mensajeDeReserva(new ConvexError({ code: "INVALID_INPUT", message: "Elegí una fecha válida." }), "otro")).toBe("Elegí una fecha válida.");
    expect(mensajeDeReserva(new Error("stack interno"), "otro")).toBe("otro");
    expect(mensajeDeReserva(new ConvexError({ code: "X" }), "otro")).toBe("otro");
  });
});

describe("etiquetaEstado", () => {
  it.each([
    ["pendiente", "Pendiente"],
    ["confirmada", "Confirmada"],
    ["rechazada", "Rechazada"],
    ["cancelada", "Cancelada"],
    ["finalizada", "Llegó"],
    ["no_presentada", "No se presentó"],
  ])("%s → %s", (estado, texto) => expect(etiquetaEstado(estado)).toBe(texto));
  it("un estado desconocido no revienta", () => expect(etiquetaEstado("rara")).toBe("rara"));
});

describe("enlaces y fechas", () => {
  it("rutaReserva y urlReserva", () => {
    expect(rutaReserva("abc123")).toBe("/reserva/abc123");
    expect(urlReserva("https://bar.test", "abc123")).toBe("https://bar.test/reserva/abc123");
  });
  it("textoEnlace: el enlace visible, sin protocolo; sin origen queda la ruta", () => {
    expect(textoEnlace("https://bar.test", "abc123")).toBe("bar.test/reserva/abc123");
    expect(textoEnlace("http://localhost:3000", "abc")).toBe("localhost:3000/reserva/abc");
    expect(textoEnlace("", "abc123")).toBe("/reserva/abc123");
  });
  it("rotuloFecha: día de la semana en español", () => {
    expect(rotuloFecha("2026-11-19")).toBe("jueves 19/11/2026");
    expect(rotuloFecha("2026-11-22")).toBe("domingo 22/11/2026");
  });
});
