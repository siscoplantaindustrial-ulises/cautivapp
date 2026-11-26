import { describe, expect, it } from "vitest";
import { ESTADOS_PAGO } from "@/lib/pagos/devolucion";
import { armarCobro, partesDeTexto, MOTIVO_ANULACION_MAX, motivoDeAnulacion, puedeAnularCobros, puedeAnularPago, puedeCerrarPagada, resumenDeMesa, type EstadoCobro } from "./cobro-mesa";

const estado = (e: Partial<EstadoCobro> = {}): EstadoCobro => ({ saldo: 10000, disponible: 10000, reservado: 0, enProceso: 0, pagada: false, division: null, ...e });
const division = { partes: 3, pagadas: 1, enCurso: 0, faltan: 2 };

describe("S12: resumen de la mesa para el mozo", () => {
  it("muestra falta, reservado y en proceso, y deja cobrar mientras haya saldo disponible", () => {
    const r = resumenDeMesa(estado({ saldo: 6000, disponible: 4000, reservado: 2000, enProceso: 2000 }))!;
    expect(r).toMatchObject({ falta: 6000, reservado: 2000, enProceso: 2000, pagada: false, puedeCobrar: true, hayPagoEnCurso: true });
  });

  it("con todo reservado por comensales no se puede cobrar y se avisa", () => {
    const r = resumenDeMesa(estado({ saldo: 6000, disponible: 0, reservado: 6000, enProceso: 6000 }))!;
    expect(r.puedeCobrar).toBe(false);
    expect(r.hayPagoEnCurso).toBe(true);
  });

  it("la división dice 'faltan 2 de 3'", () => {
    expect(resumenDeMesa(estado({ division }))!.division).toEqual({ partes: 3, faltan: 2, libres: 2, puedeCambiar: false });
    expect(resumenDeMesa(estado())!.division).toBeNull();
  });

  it("pagada: nada que cobrar, y Cerrar se ofrece solo con tables.close", () => {
    const r = resumenDeMesa(estado({ saldo: 0, disponible: 0, pagada: true }));
    expect(r).toMatchObject({ pagada: true, puedeCobrar: false });
    expect(puedeCerrarPagada(r, ["tables.close"])).toBe(true);
    expect(puedeCerrarPagada(r, ["payments.register"])).toBe(false);
    expect(puedeCerrarPagada(resumenDeMesa(estado()), ["tables.close"])).toBe(false);
  });

  it("sin estado todavía no hay resumen", () => {
    expect(resumenDeMesa(null)).toBeNull();
  });
});

describe("S10: armar el cobro manual", () => {
  const base = { disponible: 10000, division: null, propina: { tipo: "pct", pct: 0 } as const, textoMonto: "" };

  it("todo: sin monto, con la propina aparte", () => {
    expect(armarCobro({ ...base, forma: "todo", propina: { tipo: "pct", pct: 10 } })).toEqual({ ok: true, args: { forma: "todo", propina: 1000 }, monto: 10000 });
  });

  it("monto: pesos a centavos, mayor a cero y hasta lo disponible", () => {
    expect(armarCobro({ ...base, forma: "monto", textoMonto: "25,50" })).toEqual({ ok: true, args: { forma: "monto", monto: 2550, propina: 0 }, monto: 2550 });
    for (const t of ["", "0", "abc"]) expect(armarCobro({ ...base, forma: "monto", textoMonto: t }), t).toEqual({ ok: false, motivo: "monto" });
    expect(armarCobro({ ...base, forma: "monto", textoMonto: "100,01" })).toEqual({ ok: false, motivo: "supera" });
  });

  it("partes: estima la parte como el servidor (allocate) y exige la división", () => {
    expect(armarCobro({ ...base, forma: "partes", division })).toEqual({ ok: true, args: { forma: "partes", propina: 0 }, monto: 5000 });
    expect(armarCobro({ ...base, disponible: 1000000, forma: "partes", division: { partes: 3, pagadas: 0, enCurso: 0, faltan: 3 } })).toMatchObject({ ok: true, monto: 333334 });
    expect(armarCobro({ ...base, forma: "partes", division: null })).toEqual({ ok: false, motivo: "sin_division" });
    expect(armarCobro({ ...base, forma: "partes", division: { partes: 3, pagadas: 2, enCurso: 1, faltan: 1 } })).toEqual({ ok: false, motivo: "sin_partes" });
  });

  it("propina libre: inválida o mayor al monto se rechaza; vacía es 0", () => {
    expect(armarCobro({ ...base, forma: "todo", propina: { tipo: "libre", texto: "x" } })).toEqual({ ok: false, motivo: "propina_invalida" });
    expect(armarCobro({ ...base, forma: "todo", propina: { tipo: "libre", texto: "100,01" } })).toEqual({ ok: false, motivo: "propina_maxima" });
    expect(armarCobro({ ...base, forma: "todo", propina: { tipo: "libre", texto: "" } })).toMatchObject({ ok: true, args: { propina: 0 } });
    expect(armarCobro({ ...base, forma: "todo", propina: { tipo: "libre", texto: "50" } })).toMatchObject({ ok: true, args: { propina: 5000 } });
  });

  it("sin saldo disponible no hay cobro", () => {
    expect(armarCobro({ ...base, disponible: 0, forma: "todo" })).toEqual({ ok: false, motivo: "sin_saldo" });
  });
});

describe("S11: anular un cobro manual", () => {
  it("el motivo es obligatorio y de hasta 500 caracteres; se recorta", () => {
    expect(motivoDeAnulacion("  Error de carga ")).toBe("Error de carga");
    expect(motivoDeAnulacion("   ")).toBeNull();
    expect(motivoDeAnulacion("a".repeat(MOTIVO_ANULACION_MAX))).not.toBeNull();
    expect(motivoDeAnulacion("a".repeat(MOTIVO_ANULACION_MAX + 1))).toBeNull();
  });

  it("solo con payments.void (nunca el mozo) y solo un cobro cobrado", () => {
    expect(puedeAnularCobros(["payments.register", "payments.void"])).toBe(true);
    expect(puedeAnularCobros(["payments.register"])).toBe(false);
    expect(puedeAnularPago({ estado: "approved" }, ["payments.void"])).toBe(true);
    expect(puedeAnularPago({ estado: "annulled" }, ["payments.void"])).toBe(false);
    expect(puedeAnularPago({ estado: "approved" }, ["payments.register"])).toBe(false);
  });

  it("el estado annulled tiene etiqueta y no se muestra crudo", () => {
    expect(ESTADOS_PAGO.annulled).toBe("Anulado");
  });
});

describe("S3: partes que fija el mozo", () => {
  it("entero entre 2 y 30; lo demás es inválido", () => {
    expect(partesDeTexto(" 3 ")).toBe(3);
    expect(partesDeTexto("2")).toBe(2);
    expect(partesDeTexto("30")).toBe(30);
    for (const t of ["", "1", "31", "2,5", "abc", "-3", "0"]) expect(partesDeTexto(t), t).toBeNull();
  });
});
