import { describe, expect, it } from "vitest";
import {
  componerConDescuento,
  evaluarPromo,
  itemSinPromo,
  MENSAJES_PROMO,
  validarPromo,
  type ItemPromo,
  type PromoMotor,
} from "./promos";

const ZONA = "America/Argentina/Buenos_Aires";
/** Wall-clock time in Buenos Aires (UTC-3). 2026-11-17 is a Tuesday (dia 2). */
const ar = (fechaHora: string) => Date.parse(`${fechaHora}:00-03:00`);

const ITEM: ItemPromo = { productId: "p1", categoryId: "c1", precioUnitario: 10000, cantidad: 1 };
let n = 0;
const promo = (over: Partial<PromoMotor> = {}): PromoMotor => ({
  id: `promo${++n}`,
  tipo: "porcentaje",
  valor: 20,
  alcance: "producto",
  productIds: ["p1"],
  vigenciaDesde: "2026-11-01",
  vigenciaHasta: "2026-11-30",
  dias: [2],
  horaDesde: "20:00",
  horaHasta: "23:00",
  usosUsados: 0,
  estado: "activa",
  creadoEn: n,
  ...over,
});
const martes = ar("2026-11-17T21:00");
const evaluar = (promos: PromoMotor[], over: { item?: Partial<ItemPromo>; ahora?: number; previas?: number; anfitrion?: boolean } = {}) =>
  evaluarPromo({
    promos,
    item: { ...ITEM, ...over.item },
    ahora: over.ahora ?? martes,
    zonaHoraria: ZONA,
    unidadesPrevias2x1: over.previas,
    bonificadoAnfitrion: over.anfitrion,
  });

describe("S2: día, horario y vigencia en la hora del bar", () => {
  it("martes 20 a 23 h: aplica a las 22:59 y no a las 23:01", () => {
    const p = promo();
    expect(evaluar([p], { ahora: ar("2026-11-17T22:59") })?.promoId).toBe(p.id);
    expect(evaluar([p], { ahora: ar("2026-11-17T23:01") })).toBeNull();
  });
  it("el extremo es inclusivo al minuto: a las 23:00 (y 23:00:59) aplica; el inicio también", () => {
    const p = promo();
    expect(evaluar([p], { ahora: ar("2026-11-17T23:00") })?.promoId).toBe(p.id);
    expect(evaluar([p], { ahora: ar("2026-11-17T23:00") + 59_000 })?.promoId).toBe(p.id);
    expect(evaluar([p], { ahora: ar("2026-11-17T20:00") })?.promoId).toBe(p.id);
    expect(evaluar([p], { ahora: ar("2026-11-17T19:59") })).toBeNull();
  });
  it("otro día de la semana no aplica", () => {
    expect(evaluar([promo()], { ahora: ar("2026-11-18T21:00") })).toBeNull();
  });
  it("evalúa en la zona del bar, no en UTC: las 23:30 UTC del martes son las 20:30 del martes en el bar", () => {
    expect(evaluar([promo()], { ahora: Date.parse("2026-11-17T23:30:00Z") })).not.toBeNull();
    // 01:30 UTC del miércoles = martes 22:30 en el bar.
    expect(evaluar([promo()], { ahora: Date.parse("2026-11-18T01:30:00Z") })).not.toBeNull();
    // 22:30 UTC del martes = 19:30 en el bar: fuera de la franja aunque UTC diga 22:30.
    expect(evaluar([promo()], { ahora: Date.parse("2026-11-17T22:30:00Z") })).toBeNull();
  });
  it("antes y después de la vigencia no aplica; los días de borde sí", () => {
    const p = promo({ vigenciaDesde: "2026-11-17", vigenciaHasta: "2026-11-24" });
    expect(evaluar([p], { ahora: ar("2026-11-10T21:00") })).toBeNull();
    expect(evaluar([p], { ahora: ar("2026-12-01T21:00") })).toBeNull();
    expect(evaluar([p], { ahora: ar("2026-11-17T21:00") })).not.toBeNull();
    expect(evaluar([p], { ahora: ar("2026-11-24T21:00") })).not.toBeNull();
    expect(evaluar([p], { ahora: ar("2026-12-01T21:00") })).toBeNull();
  });
});

describe("estado", () => {
  it("solo las activas aplican: borrador, pausada y vencida no", () => {
    for (const estado of ["borrador", "pausada", "vencida"] as const) expect(evaluar([promo({ estado })])).toBeNull();
    expect(evaluar([promo({ estado: "activa" })])).not.toBeNull();
  });
});

describe("tipos y límites del porcentaje", () => {
  it("porcentaje: redondea al centavo más cercano por unidad y respeta 1 y 100", () => {
    expect(evaluar([promo({ valor: 20 })])?.descuentoPorUnidad).toEqual([2000]);
    expect(evaluar([promo({ valor: 1 })])?.descuentoPorUnidad).toEqual([100]);
    expect(evaluar([promo({ valor: 100 })])?.descuentoPorUnidad).toEqual([10000]);
    expect(evaluar([promo({ valor: 33 })], { item: { precioUnitario: 1001 } })?.descuentoPorUnidad).toEqual([330]);
    expect(evaluar([promo({ valor: 50 })], { item: { precioUnitario: 1001 } })?.descuentoPorUnidad).toEqual([501]);
  });
  it("el redondeo es por unidad: 50 % de 1001 × 3 unidades da [501, 501, 501]", () => {
    expect(evaluar([promo({ valor: 50 })], { item: { precioUnitario: 1001, cantidad: 3 } })).toMatchObject({
      descuentoPorUnidad: [501, 501, 501],
      descuentoTotal: 1503,
    });
  });
  it("monto: cada unidad, sin pasar de su precio", () => {
    const r = evaluar([promo({ tipo: "monto", valor: 3000 })], { item: { cantidad: 2 } });
    expect(r).toMatchObject({ descuentoPorUnidad: [3000, 3000], descuentoTotal: 6000, unidadesBonificadas: 2 });
    expect(evaluar([promo({ tipo: "monto", valor: 15000 })])?.descuentoPorUnidad).toEqual([10000]);
  });
  it("un descuento de 0 no es una promo aplicada", () => {
    expect(evaluar([promo({ valor: 20 })], { item: { precioUnitario: 0 } })).toBeNull();
  });
});

describe("alcance", () => {
  it("producto: solo los productos de la promo", () => {
    expect(evaluar([promo()], { item: { productId: "otro" } })).toBeNull();
  });
  it("categoría: los productos de esas categorías", () => {
    const p = promo({ alcance: "categoria", productIds: undefined, categoryIds: ["c1"] });
    expect(evaluar([p])).not.toBeNull();
    expect(evaluar([p], { item: { categoryId: "c9" } })).toBeNull();
  });
  it("S7 cuenta: aplica a cualquier ítem cargado dentro de la franja", () => {
    const p = promo({ alcance: "cuenta", productIds: undefined });
    expect(evaluar([p], { item: { productId: "x", categoryId: "y" } })).not.toBeNull();
    expect(evaluar([p], { item: { productId: "x" }, ahora: ar("2026-11-17T23:01") })).toBeNull();
  });
});

describe("S3: nunca se acumulan, gana la de mayor beneficio en dinero", () => {
  it("dos promos → gana la mayor", () => {
    const chica = promo({ valor: 10 });
    const grande = promo({ valor: 30 });
    expect(evaluar([chica, grande])).toMatchObject({ promoId: grande.id, descuentoPorUnidad: [3000] });
    expect(evaluar([grande, chica])?.promoId).toBe(grande.id);
  });
  it("compara dinero, no porcentaje: un monto fijo puede ganarle a un porcentaje", () => {
    const pct = promo({ valor: 10 });
    const monto = promo({ tipo: "monto", valor: 1500 });
    expect(evaluar([pct, monto])?.promoId).toBe(monto.id);
  });
  it("el beneficio se compara sobre todas las unidades: 2x1 con 2 unidades le gana a 40 %", () => {
    const dos = promo({ tipo: "dosPorUno", valor: 0 });
    const pct = promo({ valor: 40 });
    expect(evaluar([pct, dos], { item: { cantidad: 2 } })?.promoId).toBe(dos.id);
    expect(evaluar([pct, dos], { item: { cantidad: 1 } })?.promoId).toBe(pct.id);
  });
  it("empate: gana la más antigua, y con la misma antigüedad el id menor, sin depender del orden", () => {
    const a = promo({ valor: 20, creadoEn: 5, id: "b" });
    const b = promo({ valor: 20, creadoEn: 3, id: "z" });
    expect(evaluar([a, b])?.promoId).toBe("z");
    expect(evaluar([b, a])?.promoId).toBe("z");
    const c = promo({ valor: 20, creadoEn: 3, id: "a" });
    expect(evaluar([b, c])?.promoId).toBe("a");
    expect(evaluar([c, b])?.promoId).toBe("a");
  });
  it("empate entre un 2x1 y un 50 % con cantidad 2: gana el id menor, en cualquier orden de los argumentos", () => {
    const dos = promo({ tipo: "dosPorUno", valor: 0, creadoEn: 7, id: "m" });
    const mitad = promo({ valor: 50, creadoEn: 7, id: "c" });
    const item = { cantidad: 2 };
    expect(evaluar([dos, mitad], { item })).toMatchObject({ promoId: "c", descuentoTotal: 10000 });
    expect(evaluar([mitad, dos], { item })?.promoId).toBe("c");
    const dosMenor = promo({ tipo: "dosPorUno", valor: 0, creadoEn: 7, id: "a" });
    expect(evaluar([dosMenor, mitad], { item })?.promoId).toBe("a");
    expect(evaluar([mitad, dosMenor], { item })?.promoId).toBe("a");
  });
  it("una promo que no aplica no le gana a otra por ser mayor", () => {
    const fuera = promo({ valor: 90, dias: [3] });
    const ok = promo({ valor: 10 });
    expect(evaluar([fuera, ok])?.promoId).toBe(ok.id);
  });
});

describe("S6: 2x1, de cada 2 unidades del mismo producto 1 gratis", () => {
  const dos = promo({ tipo: "dosPorUno", valor: 0 });
  it("1 unidad: nada gratis y no hay promo", () => {
    expect(evaluar([dos], { item: { cantidad: 1 } })).toBeNull();
  });
  it("2 unidades: la segunda es gratis", () => {
    expect(evaluar([dos], { item: { cantidad: 2 } })).toMatchObject({ descuentoPorUnidad: [0, 10000], descuentoTotal: 10000, unidadesBonificadas: 1 });
  });
  it("3 unidades: una gratis (la segunda), la tercera espera su par", () => {
    expect(evaluar([dos], { item: { cantidad: 3 } })).toMatchObject({ descuentoPorUnidad: [0, 10000, 0], unidadesBonificadas: 1 });
  });
  it("4 unidades: dos gratis", () => {
    expect(evaluar([dos], { item: { cantidad: 4 } })?.unidadesBonificadas).toBe(2);
  });
  it("con unidades previas del mismo producto en la sesión: 1 previa + 1 nueva → la nueva es gratis; 2 previas + 1 nueva → no", () => {
    expect(evaluar([dos], { item: { cantidad: 1 }, previas: 1 })).toMatchObject({ descuentoPorUnidad: [10000], unidadesBonificadas: 1 });
    expect(evaluar([dos], { item: { cantidad: 1 }, previas: 2 })).toBeNull();
    expect(evaluar([dos], { item: { cantidad: 3 }, previas: 1 })?.descuentoPorUnidad).toEqual([10000, 0, 10000]);
  });
});

describe("S8: límite de usos en unidades", () => {
  it("con el tope alcanzado no aplica", () => {
    expect(evaluar([promo({ limiteUsos: 5, usosUsados: 5 })])).toBeNull();
    expect(evaluar([promo({ limiteUsos: 5, usosUsados: 7 })])).toBeNull();
  });
  it("con tope parcial se bonifican solo las unidades que quedan", () => {
    const r = evaluar([promo({ valor: 20, limiteUsos: 5, usosUsados: 3 })], { item: { cantidad: 4 } });
    expect(r).toMatchObject({ descuentoPorUnidad: [2000, 2000, 0, 0], unidadesBonificadas: 2, descuentoTotal: 4000 });
  });
  it("2x1 con tope parcial cuenta las unidades gratis", () => {
    const dos = promo({ tipo: "dosPorUno", valor: 0, limiteUsos: 3, usosUsados: 2 });
    expect(evaluar([dos], { item: { cantidad: 4 } })).toMatchObject({ descuentoPorUnidad: [0, 10000, 0, 0], unidadesBonificadas: 1 });
  });
  it("sin tope no hay límite; una promo agotada cede ante otra que aún aplica", () => {
    const agotada = promo({ valor: 50, limiteUsos: 1, usosUsados: 1 });
    const otra = promo({ valor: 10 });
    expect(evaluar([agotada, otra])?.promoId).toBe(otra.id);
  });
  it("el beneficio con tope parcial se compara con lo que realmente se bonifica", () => {
    const parcial = promo({ valor: 50, limiteUsos: 1, usosUsados: 0 });
    const entera = promo({ valor: 20 });
    expect(evaluar([parcial, entera], { item: { cantidad: 3 } })?.promoId).toBe(entera.id);
  });
});

describe("S10: ítem bonificado del anfitrión", () => {
  it("no recibe promo", () => {
    expect(evaluar([promo()], { anfitrion: true })).toBeNull();
    expect(evaluar([promo()], { anfitrion: false })).not.toBeNull();
  });
  it("itemSinPromo: solo un descuento aplicado de origen anfitrion al 100 % sobre ese ítem", () => {
    const d = (over: Record<string, unknown> = {}) => ({
      origen: "anfitrion" as const,
      estado: "aplicado" as const,
      tipo: "porcentaje" as const,
      valor: 100,
      itemsAfectados: ["i1"],
      ...over,
    });
    expect(itemSinPromo([d()], "i1")).toBe(true);
    expect(itemSinPromo([d()], "i2")).toBe(false);
    expect(itemSinPromo([d({ estado: "anulado" })], "i1")).toBe(false);
    expect(itemSinPromo([d({ origen: "manual" })], "i1")).toBe(false);
    expect(itemSinPromo([d({ valor: 50 })], "i1")).toBe(false);
    expect(itemSinPromo([], "i1")).toBe(false);
  });
});

describe("S4: la promo primero, el descuento del personal sobre el precio con promo", () => {
  it("20 % promo y 10 % del personal sobre 10000 ×2: 20000 − 4000 = 16000, −1600 = 14400", () => {
    expect(componerConDescuento({ precioUnitario: 10000, cantidad: 2 }, 4000, { tipo: "porcentaje", valor: 10 })).toEqual({
      subtotalLista: 20000,
      descuentoPromo: 4000,
      subtotalConPromo: 16000,
      descuentoPersonal: 1600,
      total: 14400,
    });
  });
  it("monto del personal: se topa en el precio con promo", () => {
    const r = componerConDescuento({ precioUnitario: 10000, cantidad: 1 }, 2000, { tipo: "monto", valor: 9000 });
    expect(r).toMatchObject({ subtotalConPromo: 8000, descuentoPersonal: 8000, total: 0 });
  });
  it("sin descuento del personal o sin promo", () => {
    expect(componerConDescuento({ precioUnitario: 10000, cantidad: 1 }, 2000, null)).toMatchObject({ descuentoPersonal: 0, total: 8000 });
    expect(componerConDescuento({ precioUnitario: 10000, cantidad: 1 }, 0, { tipo: "porcentaje", valor: 15 })).toMatchObject({ descuentoPersonal: 1500, total: 8500 });
  });
  it("redondea como los descuentos puntuales: al centavo más cercano", () => {
    const r = componerConDescuento({ precioUnitario: 1001, cantidad: 1 }, 0, { tipo: "porcentaje", valor: 50 });
    expect(r.descuentoPersonal).toBe(501);
  });
});

describe("promo-libre: el motor automático nunca aplica una libre", () => {
  it("una libre activa, en su franja y que cubre el producto no gana ni compite", () => {
    const libre = promo({ tipo: "libre", valor: 2500000 });
    expect(evaluar([libre])).toBeNull();
    const otra = promo({ valor: 10 });
    expect(evaluar([libre, otra])?.promoId).toBe(otra.id);
  });

  it("validarPromo: monto entero positivo, sin 'cuenta' y sin tope de usos", () => {
    const e = { nombre: "Libre", tipo: "libre", valor: 2500000, alcance: "producto", productIds: ["p1"], vigenciaDesde: "2026-11-01", vigenciaHasta: "2026-11-30", dias: [4], horaDesde: "20:00", horaHasta: "23:00" } as const;
    expect(validarPromo(e)).toBeNull();
    expect(validarPromo({ ...e, valor: 0 })).toBe(MENSAJES_PROMO.monto);
    expect(validarPromo({ ...e, alcance: "cuenta" })).toBe(MENSAJES_PROMO.libreAlcance);
    expect(validarPromo({ ...e, limiteUsos: 3 })).toBe(MENSAJES_PROMO.libreSinLimite);
  });
});
