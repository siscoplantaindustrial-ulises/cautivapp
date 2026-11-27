import { describe, expect, it } from "vitest";
import {
  clavePagoEnCurso,
  pagoMpPropio,
  estadoDeDivision,
  guardarPagoEnCurso,
  leerPagoEnCurso,
  olvidarPagoEnCurso,
  propinaDeEleccion,
  propinaSugerida,
  PROPINAS_SUGERIDAS,
  MEDIOS,
  pedidoPropio,
  resultadoDelPedido,
  vistaDelEstado,
  vistaDelPago,
  type AlmacenPago,
} from "./pago-mesa";

const estado = (o: Partial<Parameters<typeof vistaDelEstado>[0] & object> = {}) => ({
  saldo: 1_000_000,
  disponible: 1_000_000,
  reservado: 0,
  enProceso: 0,
  pagada: false,
  division: null,
  ...o,
});

describe("propina (S8)", () => {
  it("ofrece 0, 10 y 15 %", () => expect(PROPINAS_SUGERIDAS).toEqual([0, 10, 15]));
  it("calcula el porcentaje en centavos enteros, aparte del monto", () => {
    expect(propinaSugerida(1_000_000, 10)).toBe(100_000);
    expect(propinaSugerida(333_334, 15)).toBe(50_000);
    expect(propinaSugerida(1_000_000, 0)).toBe(0);
  });
  it("monto libre: pesos escritos a centavos; vacío = 0; inválido = error", () => {
    expect(propinaDeEleccion({ tipo: "libre", texto: "1.500,50" }, 1_000_000)).toEqual({ ok: true, propina: 150_050 });
    expect(propinaDeEleccion({ tipo: "libre", texto: "" }, 1_000_000)).toEqual({ ok: true, propina: 0 });
    expect(propinaDeEleccion({ tipo: "libre", texto: "abc" }, 1_000_000)).toEqual({ ok: false, motivo: "invalida" });
  });
  it("monto libre mayor al 100 % del monto no se acepta", () => {
    expect(propinaDeEleccion({ tipo: "libre", texto: "10000" }, 1_000_000)).toEqual({ ok: true, propina: 1_000_000 });
    expect(propinaDeEleccion({ tipo: "libre", texto: "10000,01" }, 1_000_000)).toEqual({ ok: false, motivo: "maxima" });
  });
  it("porcentaje elegido", () => expect(propinaDeEleccion({ tipo: "pct", pct: 10 }, 20_000)).toEqual({ ok: true, propina: 2_000 }));
});

describe("división (S3)", () => {
  it("sin división: se puede fijar", () => {
    expect(estadoDeDivision(null)).toEqual({ tipo: "sin" });
  });
  it("dividida en 3 sin pagos: faltan 3, se puede cambiar", () => {
    expect(estadoDeDivision({ partes: 3, pagadas: 0, enCurso: 0, faltan: 3 })).toEqual({ tipo: "fija", partes: 3, faltan: 3, libres: 3, puedeCambiar: true });
  });
  it("una parte pagada: faltan 2 de 3, ya no se cambia", () => {
    expect(estadoDeDivision({ partes: 3, pagadas: 1, enCurso: 0, faltan: 2 })).toEqual({ tipo: "fija", partes: 3, faltan: 2, libres: 2, puedeCambiar: false });
  });
  it("una parte en curso bloquea el cambio y no queda libre", () => {
    expect(estadoDeDivision({ partes: 3, pagadas: 1, enCurso: 1, faltan: 2 })).toEqual({ tipo: "fija", partes: 3, faltan: 2, libres: 1, puedeCambiar: false });
  });
  it("todas tomadas: agotada", () => {
    expect(estadoDeDivision({ partes: 2, pagadas: 1, enCurso: 1, faltan: 1 })).toMatchObject({ tipo: "fija", libres: 0 });
  });
});

describe("vistaDelEstado (S12)", () => {
  it("sin datos: cargando", () => expect(vistaDelEstado(null)).toEqual({ tipo: "cargando" }));
  it("saldo disponible: se puede pagar y muestra cuánto falta", () => {
    expect(vistaDelEstado(estado())).toEqual({ tipo: "pagable", falta: 1_000_000, disponible: 1_000_000 });
  });
  it("pagada derivada", () => {
    expect(vistaDelEstado(estado({ saldo: 0, disponible: 0, pagada: true }))).toEqual({ tipo: "pagada", falta: 0 });
  });
  it("todo reservado por otro comensal: no se puede pagar", () => {
    expect(vistaDelEstado(estado({ disponible: 0, reservado: 1_000_000 }))).toEqual({ tipo: "en_curso", falta: 1_000_000 });
  });
  it("mesa sin consumo: nada para pagar", () => {
    expect(vistaDelEstado(estado({ saldo: 0, disponible: 0 }))).toEqual({ tipo: "sin_saldo", falta: 0 });
  });
});

describe("vistaDelPago (retorno de Mercado Pago)", () => {
  const p = (o: object = {}) => ({ estado: "pending", monto: 100, propina: 0, total: 100, checkoutUrl: null as string | null, falloPreferencia: false, ...o });
  it("sin datos: cargando", () => expect(vistaDelPago(null)).toEqual({ tipo: "cargando" }));
  it("pending con checkout: redirigir", () => {
    expect(vistaDelPago(p({ checkoutUrl: "https://mp/x" }))).toEqual({ tipo: "redirigir", url: "https://mp/x" });
  });
  it("sin checkout todavía: preparando", () => {
    expect(vistaDelPago(p())).toEqual({ tipo: "preparando" });
    expect(vistaDelPago(p({ estado: "created" }))).toEqual({ tipo: "preparando" });
  });
  it("Mercado Pago no respondió", () => expect(vistaDelPago(p({ falloPreferencia: true }))).toEqual({ tipo: "no_responde" }));
  it("processing: procesando", () => expect(vistaDelPago(p({ estado: "processing" }))).toEqual({ tipo: "procesando" }));
  it("approved: aprobado", () => expect(vistaDelPago(p({ estado: "approved" }))).toEqual({ tipo: "aprobado" }));
  it("rejected, expired, cancelled: no aprobado", () => {
    for (const estado of ["rejected", "expired", "cancelled"]) expect(vistaDelPago(p({ estado }))).toEqual({ tipo: "no_aprobado" });
  });
});

describe("medio de pago (S15)", () => {
  it("ofrece Mercado Pago, Efectivo y Tarjeta (una sola opción de tarjeta)", () => {
    expect(MEDIOS).toEqual(["mercadopago", "efectivo", "tarjeta"]);
  });
});

describe("pedido de pago al mozo (S17)", () => {
  const ped = (o: object = {}) => ({ _id: "p1", medio: "efectivo" as const, monto: 1_000_000, propina: 50_000, total: 1_050_000, creadoEn: 1, propio: true as const, ...o });
  it("sin pedidos: no hay espera", () => {
    expect(pedidoPropio(null)).toBeNull();
    expect(pedidoPropio([])).toBeNull();
  });
  it("toma el primer pedido propio, con monto + propina", () => {
    expect(pedidoPropio([ped()])).toEqual({ pagoId: "p1", medio: "efectivo", monto: 1_000_000, propina: 50_000, total: 1_050_000 });
  });
  it("ignora pedidos que no son propios", () => {
    expect(pedidoPropio([ped({ propio: undefined })])).toBeNull();
  });
  it("el pedido desaparece y el saldo bajó: cobrado", () => {
    expect(resultadoDelPedido({ pagoId: "p1", saldo: 2_000_000 }, [], 1_000_000)).toBe("cobrado");
  });
  it("el pedido desaparece y el saldo no bajó: cancelado", () => {
    expect(resultadoDelPedido({ pagoId: "p1", saldo: 2_000_000 }, [], 2_000_000)).toBe("cancelado");
  });
  it("el pedido sigue pendiente: sin resultado", () => {
    expect(resultadoDelPedido({ pagoId: "p1", saldo: 2_000_000 }, [{ pagoId: "p1" }], 2_000_000)).toBeNull();
  });
});

describe("pago en curso guardado en el dispositivo", () => {
  const almacen = (): AlmacenPago & { datos: Map<string, string> } => {
    const datos = new Map<string, string>();
    return { datos, getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) };
  };
  it("guarda, lee y olvida por mesa", () => {
    const a = almacen();
    expect(leerPagoEnCurso(a, "qr1")).toBeNull();
    guardarPagoEnCurso(a, "qr1", "pago123");
    expect(leerPagoEnCurso(a, "qr1")).toBe("pago123");
    expect(leerPagoEnCurso(a, "qr2")).toBeNull();
    olvidarPagoEnCurso(a, "qr1");
    expect(leerPagoEnCurso(a, "qr1")).toBeNull();
    expect(clavePagoEnCurso("qr1")).toContain("qr1");
  });
  it("un almacén que falla no rompe", () => {
    const roto: AlmacenPago = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); }, removeItem: () => { throw new Error("x"); } };
    expect(leerPagoEnCurso(roto, "q")).toBeNull();
    expect(() => guardarPagoEnCurso(roto, "q", "p")).not.toThrow();
    expect(() => olvidarPagoEnCurso(roto, "q")).not.toThrow();
  });
});

describe("S19: el pago pendiente propio con Mercado Pago (viene del servidor)", () => {
  const base = { _id: "p1", estado: "pending", monto: 400000, propina: 40000, total: 440000, checkoutUrl: "https://mp.test/checkout/ORD1", falloPreferencia: false, cancelando: false, rechazo: null };

  it("sin pago abierto no hay nada que mostrar (se puede pagar)", () => {
    expect(pagoMpPropio(undefined)).toBeNull();
    expect(pagoMpPropio(null)).toBeNull();
    expect(pagoMpPropio([])).toBeNull();
  });

  it("pendiente con checkout: 'Seguir con el pago' al mismo link y 'Cancelar pago'", () => {
    expect(pagoMpPropio([base])).toEqual({
      pagoId: "p1", total: 440000, monto: 400000, propina: 40000,
      seguirUrl: "https://mp.test/checkout/ORD1", puedeCancelar: true, cancelando: false, procesando: false, sinCheckout: null, rechazo: null,
    });
  });

  it("el checkout vencido por tiempo no se ofrece: solo cancelar", () => {
    expect(pagoMpPropio([{ ...base, checkoutUrl: null }])).toMatchObject({ seguirUrl: null, sinCheckout: "vencido", puedeCancelar: true });
  });

  it("recién creado: preparando; si Mercado Pago falló, no responde; igual se puede cancelar", () => {
    expect(pagoMpPropio([{ ...base, estado: "created", checkoutUrl: null }])).toMatchObject({ seguirUrl: null, sinCheckout: "preparando", puedeCancelar: true });
    expect(pagoMpPropio([{ ...base, estado: "created", checkoutUrl: null, falloPreferencia: true }])).toMatchObject({ sinCheckout: "no_responde", puedeCancelar: true });
  });

  it("procesándose en Mercado Pago no se puede cancelar", () => {
    expect(pagoMpPropio([{ ...base, estado: "processing" }])).toMatchObject({ procesando: true, puedeCancelar: false, seguirUrl: null });
  });

  it("con una cancelación en camino no se pide otra; si Mercado Pago la rechazó se muestra el motivo y se puede reintentar", () => {
    expect(pagoMpPropio([{ ...base, cancelando: true }])).toMatchObject({ cancelando: true, puedeCancelar: false });
    expect(pagoMpPropio([{ ...base, rechazo: "No pudimos cancelar el pago en Mercado Pago. Probá de nuevo en unos minutos." }])).toMatchObject({
      puedeCancelar: true, cancelando: false, rechazo: "No pudimos cancelar el pago en Mercado Pago. Probá de nuevo en unos minutos.",
    });
  });

  it("es un pago por comensal: se toma el primero", () => {
    expect(pagoMpPropio([base, { ...base, _id: "p2" }])?.pagoId).toBe("p1");
  });
});

import { partesMaximas, partesValidas, puedeDividirEnPartes } from "./pago-mesa";

describe("pago-por-items S12: las partes iguales llegan hasta los comensales", () => {
  it("el máximo es min(30, comensales); sin dato queda el viejo 30", () => {
    expect(partesMaximas(2)).toBe(2);
    expect(partesMaximas(30)).toBe(30);
    expect(partesMaximas(50)).toBe(30);
    expect(partesMaximas(undefined)).toBe(30);
  });

  it("valida enteros de 2 al máximo", () => {
    expect(partesValidas(2, 2)).toBe(true);
    expect(partesValidas(3, 2)).toBe(false);
    expect(partesValidas(30, 50)).toBe(true);
    expect(partesValidas(31, 50)).toBe(false);
    for (const n of [0, 1, 2.5]) expect(partesValidas(n, 50)).toBe(false);
  });

  it("con 1 comensal no se ofrece dividir, salvo que la mesa ya esté dividida", () => {
    const division = { partes: 3, pagadas: 0, enCurso: 0, faltan: 3 };
    expect(puedeDividirEnPartes({ comensales: 1, division: null })).toBe(false);
    expect(puedeDividirEnPartes({ comensales: 2, division: null })).toBe(true);
    expect(puedeDividirEnPartes({ comensales: 1, division })).toBe(true);
    expect(puedeDividirEnPartes({ division: null })).toBe(true);
    expect(puedeDividirEnPartes(null)).toBe(true);
  });
});
