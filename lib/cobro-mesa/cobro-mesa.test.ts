import { describe, expect, it } from "vitest";
import { ESTADOS_PAGO } from "@/lib/pagos/devolucion";
import { pagosMpDeMesa, puedeCancelarPagoMp, pedidosDePago, puedeResolverPedido, vistaDeCobro, textoDeLlamado, esLlamadoDePago, rutaDeCuenta, pestanaInicial, armarCobro, partesDeTexto, MOTIVO_ANULACION_MAX, motivoDeAnulacion, puedeAnularCobros, puedeAnularPago, puedeCerrarPagada, resumenDeMesa, type EstadoCobro } from "./cobro-mesa";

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
    expect(partesDeTexto("3", 2)).toBeNull();
    expect(partesDeTexto("2", 2)).toBe(2);
    expect(partesDeTexto("30", 50)).toBe(30);
    expect(partesDeTexto("31", 50)).toBeNull();
  });
});

describe("S15 S17: pedidos de pago de los comensales", () => {
  const p = (id: string, medio: string, creadoEn: number, monto = 1000, propina = 100) => ({ _id: id, medio, monto, propina, total: monto + propina, creadoEn });
  const fila = (id: string, medio: string, estado: string, creadoEn: number, monto = 1000, propina = 100) => ({ _id: id, medio, estado, monto, propina, creadoEn });

  it("une pedidos de estadoDeMesa y cobros pendientes sin duplicar, del más viejo al más nuevo", () => {
    const r = pedidosDePago([p("b", "tarjeta", 20), p("a", "efectivo", 10)], [fila("a", "efectivo", "pending", 10), fila("c", "efectivo", "pending", 15, 500, 0)]);
    expect(r.map((x: { _id: string }) => x._id)).toEqual(["a", "c", "b"]);
    expect(r[1]).toEqual({ _id: "c", medio: "efectivo", monto: 500, propina: 0, total: 500, creadoEn: 15 });
  });

  it("ignora cobros aprobados, anulados y medios que no son pedidos", () => {
    const r = pedidosDePago(null, [fila("a", "efectivo", "approved", 1), fila("b", "tarjeta", "annulled", 2), fila("c", "transferencia", "pending", 3)]);
    expect(r).toEqual([]);
  });

  it("sin datos no hay pedidos", () => {
    expect(pedidosDePago(null, null)).toEqual([]);
    expect(pedidosDePago(undefined, undefined)).toEqual([]);
  });

  it("confirmar y cancelar piden payments.register", () => {
    expect(puedeResolverPedido(["payments.register"])).toBe(true);
    expect(puedeResolverPedido(["tables.close"])).toBe(false);
  });

  it("un cobro pendiente se ve distinto y nunca ofrece Anular, ni con payments.void", () => {
    expect(vistaDeCobro("pending")).toBe("pendiente");
    expect(vistaDeCobro("approved")).toBe("cobrado");
    expect(vistaDeCobro("annulled")).toBe("anulado");
    expect(puedeAnularPago({ estado: "pending" }, ["payments.register", "payments.void"])).toBe(false);
  });
});

describe("S16: el llamado de pago en Mis mesas", () => {
  it("muestra el texto del llamado de pago tal cual, sin rótulo 'Otro:'", () => {
    const l = { motivo: "otro" as const, texto: "Quiere pagar con efectivo: $ 10.500,00", pagoId: "p1" };
    expect(textoDeLlamado(l)).toBe("Quiere pagar con efectivo: $ 10.500,00");
    expect(esLlamadoDePago(l)).toBe(true);
  });

  it("se distingue por el pagoId, no por el texto: un 'otro' común con el mismo texto sigue igual", () => {
    expect(textoDeLlamado({ motivo: "otro", texto: "Quiere pagar con efectivo: $ 1,00" })).toBe("Otro: Quiere pagar con efectivo: $ 1,00");
    expect(esLlamadoDePago({ motivo: "otro", texto: "Quiere pagar con efectivo: $ 1,00" } as { pagoId?: string })).toBe(false);
  });

  it("los demás llamados conservan su texto de siempre", () => {
    expect(textoDeLlamado({ motivo: "otro", texto: "una servilleta" })).toBe("Otro: una servilleta");
    expect(textoDeLlamado({ motivo: "otro", texto: null })).toBe("Otro");
    expect(textoDeLlamado({ motivo: "pedir_cuenta", texto: null })).toBe("Pedir la cuenta");
  });

  it("el atajo abre la pestaña Cuenta de la mesa", () => {
    expect(rutaDeCuenta("mesa1")).toBe("/mozo/mesa/mesa1?pestana=cuenta");
    expect(pestanaInicial("?pestana=cuenta")).toBe("cuenta");
    expect(pestanaInicial("")).toBe("cargar");
    expect(pestanaInicial("?pestana=otra")).toBe("cargar");
  });
});

describe("S19: pagos pendientes con Mercado Pago de la mesa (mozo)", () => {
  const pago = (id: string, creadoEn: number, extra: Record<string, unknown> = {}) => ({ _id: id, estado: "pending", monto: 400000, propina: 0, total: 400000, creadoEn, cancelando: false, rechazo: null, ...extra });

  it("los lista del más viejo al más nuevo y trata null o cargando como vacío", () => {
    expect(pagosMpDeMesa(undefined)).toEqual([]);
    expect(pagosMpDeMesa(null)).toEqual([]);
    expect(pagosMpDeMesa([pago("b", 2), pago("a", 1)]).map((p) => p._id)).toEqual(["a", "b"]);
  });

  it("no modifica la lista que recibe", () => {
    const entrada = [pago("b", 2), pago("a", 1)];
    pagosMpDeMesa(entrada);
    expect(entrada.map((p) => p._id)).toEqual(["b", "a"]);
  });

  it("Cancelar pide payments.register; no hay Cobrado: no se cancela en proceso ni con una cancelación en camino", () => {
    expect(puedeCancelarPagoMp(pago("a", 1), ["payments.register"])).toBe(true);
    expect(puedeCancelarPagoMp(pago("a", 1), ["tables.close"])).toBe(false);
    expect(puedeCancelarPagoMp(pago("a", 1), [])).toBe(false);
    expect(puedeCancelarPagoMp(pago("a", 1, { estado: "processing" }), ["payments.register"])).toBe(false);
    expect(puedeCancelarPagoMp(pago("a", 1, { cancelando: true }), ["payments.register"])).toBe(false);
    expect(puedeCancelarPagoMp(pago("a", 1, { estado: "created" }), ["payments.register"])).toBe(true);
  });
});
