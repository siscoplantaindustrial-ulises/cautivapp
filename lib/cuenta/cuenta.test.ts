import { describe, expect, it } from "vitest";
import type { Cuenta } from "@/convex/_lib/cuenta";
import { puedeCobrar, vistaCuenta } from "./cuenta";

const base: Cuenta = { items: [], consumo: 0, descuentos: 0, pagado: 0, enProceso: 0, saldo: 0 };
const item = (o: object = {}) => ({ anulado: false as const, nombre: "Locro", opciones: [], cantidad: 1, precioUnitario: 100, subtotal: 100, descuento: 0, pagado: false, ...o });

describe("vistaCuenta", () => {
  it("sin ítems es una cuenta vacía", () => {
    expect(vistaCuenta(base).vacia).toBe(true);
    expect(vistaCuenta({ ...base, items: [item()] }).vacia).toBe(false);
  });
  it("descuentos y en proceso solo aparecen si son mayores a 0", () => {
    const v = vistaCuenta({ ...base, items: [item()] });
    expect(v.mostrarDescuentos).toBe(false);
    expect(v.mostrarEnProceso).toBe(false);
    const w = vistaCuenta({ ...base, items: [item()], descuentos: 10, enProceso: 5 });
    expect(w.mostrarDescuentos).toBe(true);
    expect(w.mostrarEnProceso).toBe(true);
  });
  it("sin descuento no hay marca ni línea de descuentos", () => {
    const v = vistaCuenta({ ...base, items: [item()], consumo: 100, saldo: 100 });
    expect(v.mostrarDescuentos).toBe(false);
    expect(v.items).toEqual([{ conDescuento: false, descuento: 0, neto: 100 }]);
  });
  it("un descuento de ítem marca esa línea con su monto y su neto", () => {
    const v = vistaCuenta({ ...base, items: [item({ descuento: 30 }), item()], consumo: 200, descuentos: 30, saldo: 170 });
    expect(v.mostrarDescuentos).toBe(true);
    expect(v.items).toEqual([
      { conDescuento: true, descuento: 30, neto: 70 },
      { conDescuento: false, descuento: 0, neto: 100 },
    ]);
  });
  it("un descuento de la cuenta repartido marca cada línea afectada; las anuladas no", () => {
    const anulado = { anulado: true as const, nombre: "Flan", opciones: [], cantidad: 1 };
    const v = vistaCuenta({ ...base, items: [item({ descuento: 7 }), anulado, item({ descuento: 8 }), item({ pagado: true })], consumo: 300, descuentos: 15, saldo: 285 });
    expect(v.mostrarDescuentos).toBe(true);
    expect(v.items).toEqual([
      { conDescuento: true, descuento: 7, neto: 93 },
      { conDescuento: false, descuento: 0, neto: 0 },
      { conDescuento: true, descuento: 8, neto: 92 },
      { conDescuento: false, descuento: 0, neto: 100 },
    ]);
  });
  it("un saldo negativo es a favor, por su valor absoluto", () => {
    expect(vistaCuenta({ ...base, saldo: -300 })).toMatchObject({ aFavor: true, saldoMostrado: 300 });
    expect(vistaCuenta({ ...base, saldo: 300 })).toMatchObject({ aFavor: false, saldoMostrado: 300 });
    expect(vistaCuenta({ ...base, saldo: 0 })).toMatchObject({ aFavor: false, saldoMostrado: 0 });
  });
});

describe("puedeCobrar", () => {
  const c = { ...base, saldo: 500 };
  it("solo con permiso, saldo > 0 y nada en proceso", () => {
    expect(puedeCobrar(c, ["payments.register"])).toBe(true);
    expect(puedeCobrar(c, ["orders.read"])).toBe(false);
    expect(puedeCobrar({ ...c, saldo: 0 }, ["payments.register"])).toBe(false);
    expect(puedeCobrar({ ...c, saldo: -1 }, ["payments.register"])).toBe(false);
    expect(puedeCobrar({ ...c, enProceso: 1 }, ["payments.register"])).toBe(false);
  });
  it("mientras la cuenta no cargó no se puede cobrar", () => {
    expect(puedeCobrar(undefined, ["payments.register"])).toBe(false);
    expect(puedeCobrar(null, ["payments.register"])).toBe(false);
  });
});

import { MSG_CAMBIO_ASIGNACION, esCambioAjeno, alternarPersona, asignadasDe, estadoDeItem, itemsAsignables, unirIguales, vistaPorPersona } from "./cuenta";

const vivo = (o: object = {}) => ({ ...item(), itemId: "i1", enProceso: false, falta: 100, libre: { numerador: 1, denominador: 1 }, ...o });
const porPersona = {
  personas: [
    {
      id: "a",
      nombre: "Ana",
      subtotal: 550,
      falta: 450,
      items: [
        { itemId: "i1", nombre: "Pizza", opciones: [], cantidad: 1, monto: 450, compartido: true, bonificado: false, pagado: false, enProceso: true, falta: 450 },
        { itemId: "i3", nombre: "Flan", opciones: [], cantidad: 1, monto: 100, compartido: true, bonificado: false, pagado: true, enProceso: false, falta: 0 },
      ],
    },
    { id: "b", nombre: "Beto", subtotal: 0, falta: 0, items: [] },
  ],
  sinAsignar: [{ itemId: "i3", nombre: "Flan", opciones: [], cantidad: 1, neto: 200, bonificado: false, pagado: false, enProceso: false }],
};

describe("S4: la cuenta agrupada por persona", () => {
  it("sin personas no hay vista agrupada (el ticket queda como hoy)", () => {
    expect(vistaPorPersona({ ...base, items: [item()] })).toBeNull();
  });

  it("cada persona con su subtotal, lo que falta y el estado de cada ítem; sin quién pagó", () => {
    const v = vistaPorPersona({ ...base, items: [item()], porPersona } as never)!;
    expect(v.personas.map((p) => [p.nombre, p.subtotal, p.falta, p.saldada])).toEqual([["Ana", 550, 450, false]]);
    // «De todos» (i3) is only in its own group: no person's card lists it, but its equal share stays in subtotal and falta.
    expect(v.personas[0].items.map((i) => [i.itemId, i.monto, i.compartido, i.estado])).toEqual([["i1", 450, true, "enProceso"]]);
    expect(v.personas.every((p) => p.items.every((i) => i.itemId !== "i3"))).toBe(true);
    expect(v.sinAsignar).toEqual({ total: 200, items: [expect.objectContaining({ itemId: "i3", neto: 200, estado: "pendiente" })] });
    expect(JSON.stringify(v)).not.toMatch(/pag[oó] /i);
  });

  it("L18: una persona sin ítems propios (solo su parte de «De todos», o nada) no tiene tarjeta, y los montos de los demás no cambian", () => {
    const conParte = { id: "b", nombre: "Beto", subtotal: 100, falta: 100, items: [{ ...porPersona.personas[0].items[1], itemId: "i3", monto: 100, falta: 100 }] };
    const v = vistaPorPersona({ ...base, items: [item()], porPersona: { ...porPersona, personas: [porPersona.personas[0], conParte, porPersona.personas[1]] } } as never)!;
    expect(v.personas.map((p) => p.nombre)).toEqual(["Ana"]);
    expect(v.personas[0].subtotal).toBe(550);
    expect(v.sinAsignar.total).toBe(200);
  });

  it("una persona sin nada que pagar y con consumo está al día", () => {
    const v = vistaPorPersona({ ...base, items: [item()], porPersona: { personas: [{ ...porPersona.personas[0], falta: 0 }], sinAsignar: [] } } as never)!;
    expect(v.personas[0].saldada).toBe(true);
    expect(v.sinAsignar.items).toEqual([]);
  });

  it("estado de un ítem: pagado gana, luego en proceso, si no pendiente", () => {
    expect(estadoDeItem({ pagado: true, enProceso: true })).toBe("pagado");
    expect(estadoDeItem({ pagado: false, enProceso: true })).toBe("enProceso");
    expect(estadoDeItem({ pagado: false })).toBe("pendiente");
  });
});

describe("S3: ítems para reasignar", () => {
  const cuenta = {
    ...base,
    items: [vivo(), vivo({ itemId: "i2", nombre: "Agua", pagado: true }), vivo({ itemId: "i3", nombre: "Flan", libre: { numerador: 1, denominador: 2 } }), vivo({ itemId: "i4", enProceso: true, libre: { numerador: 0, denominador: 1 } }), { anulado: true as const, nombre: "x", opciones: [], cantidad: 1 }],
    porPersona,
  } as never;

  it("lista los ítems vivos con su estado y los cubiertos (pagado, en proceso o fracción tomada) quedan bloqueados", () => {
    const l = itemsAsignables(cuenta);
    expect(l.map((i) => [i.itemId, i.bloqueado])).toEqual([["i1", false], ["i2", true], ["i3", true], ["i4", true]]);
  });

  it("a mano (sin libre) solo bloquea lo pagado o en proceso", () => {
    const sinLibre = { ...base, items: [{ ...item(), itemId: "x" }, { ...item({ pagado: true }), itemId: "y" }, { ...item({ enProceso: true }), itemId: "z" }] } as never;
    expect(itemsAsignables(sinLibre).map((i) => i.bloqueado)).toEqual([false, true, true]);
  });

  it("las personas actuales salen de la cuenta agrupada; un ítem sin asignar no tiene ninguna", () => {
    expect(asignadasDe(cuenta, "i1")).toEqual(["a"]);
    expect(asignadasDe(cuenta, "i3")).toEqual([]);
    expect(asignadasDe(cuenta, "nope")).toEqual([]);
  });
});

describe("S3: el multi-select de nombres", () => {
  it("alterna una persona sin tocar las otras; sin nadie es 'de la mesa'", () => {
    expect(alternarPersona(["a"], "b")).toEqual(["a", "b"]);
    expect(alternarPersona(["a", "b"], "a")).toEqual(["b"]);
    expect(alternarPersona(["a"], "a")).toEqual([]);
  });
});

describe("S3: el ítem lo cambió otro mientras se editaba", () => {
  it("reconoce el CONFLICT de esperado y ningún otro error", () => {
    expect(esCambioAjeno({ data: { code: "CONFLICT", message: MSG_CAMBIO_ASIGNACION } })).toBe(true);
    expect(esCambioAjeno({ data: { code: "CONFLICT", message: "Ese ítem ya está pagado." } })).toBe(false);
    expect(esCambioAjeno(new Error(MSG_CAMBIO_ASIGNACION))).toBe(false);
    expect(esCambioAjeno(null)).toBe(false);
  });
});

describe("ítems idénticos en una sola línea del ticket", () => {
  const cerveza = (id: string, o: object = {}) => vivo({ itemId: id, nombre: "Cerveza", ...o });
  const lineas = (items: object[], o: object = {}) => unirIguales({ ...base, items, ...o } as never).items.map((i) => [i.nombre, i.cantidad, i.anulado ? null : i.subtotal]);

  it("une los iguales aunque estén salteados, en el lugar del primero, sin tocar los totales", () => {
    const c = { ...base, items: [cerveza("1"), vivo({ itemId: "2" }), cerveza("3", { cantidad: 2, subtotal: 200 }), cerveza("4")], consumo: 500, saldo: 500 } as never;
    const u = unirIguales(c);
    expect(u.items.map((i) => [i.nombre, i.cantidad])).toEqual([["Cerveza", 4], ["Locro", 1]]);
    expect(u.items[0]).toMatchObject({ subtotal: 400 });
    expect(u).toMatchObject({ consumo: 500, saldo: 500 });
  });

  it("no une los que difieren en opciones, precio, pago, promo, libre o anulación", () => {
    const promo = { nombre: "X", tipo: "monto", valor: 10, descuento: 10 };
    const distintos = [
      cerveza("1"),
      cerveza("2", { opciones: ["Rubia"] }),
      cerveza("3", { precioUnitario: 90, subtotal: 90 }),
      cerveza("4", { pagado: true }),
      cerveza("5", { enProceso: true }),
      cerveza("6", { descuento: 10 }),
      cerveza("7", { descuento: 100 }),
      cerveza("8", { descuento: 10, promo }),
      cerveza("9", { promoLibre: { nombre: "L", rol: "porLaLibre" } }),
      { anulado: true, nombre: "Cerveza", opciones: [], cantidad: 1 },
    ];
    expect(lineas(distintos)).toHaveLength(distintos.length);
  });

  it("los descuentos se suman aunque el reparto difiera en centavos, y también la promo", () => {
    const promo = (descuento: number) => ({ nombre: "X", tipo: "monto", valor: 10, descuento });
    const u = unirIguales({ ...base, items: [cerveza("1", { descuento: 33, promo: promo(10) }), cerveza("2", { descuento: 34, promo: promo(10) })] } as never);
    expect(u.items).toEqual([expect.objectContaining({ cantidad: 2, subtotal: 200, descuento: 67, promo: promo(20) })]);
  });

  it("los anulados se unen entre sí, no con los vivos", () => {
    const anulado = { anulado: true, nombre: "Cerveza", opciones: [], cantidad: 1 };
    expect(lineas([anulado, cerveza("1"), anulado])).toEqual([["Cerveza", 2, null], ["Cerveza", 1, 100]]);
  });

  const fila = (itemId: string, monto = 100) => ({ itemId, nombre: "Cerveza", opciones: [], cantidad: 1, monto, compartido: monto < 100, bonificado: false, pagado: false, enProceso: false, falta: monto });
  const suelto = (itemId: string) => ({ itemId, nombre: "Cerveza", opciones: [], cantidad: 1, neto: 100, bonificado: false, pagado: false, enProceso: false });

  it("con nombres une lo de cada comensal en su tarjeta y lo «De todos» aparte, sin mezclarlos", () => {
    const c = {
      ...base,
      items: ["1", "2", "3", "4", "5"].map((id) => cerveza(id)),
      porPersona: {
        personas: [
          { id: "a", nombre: "Ana", subtotal: 300, falta: 300, items: [fila("1"), fila("2", 50), fila("3"), fila("4", 50)] },
          { id: "b", nombre: "Beto", subtotal: 200, falta: 200, items: [fila("2", 50), fila("4", 50), fila("5")] },
        ],
        sinAsignar: [suelto("2"), suelto("4")],
      },
    } as never;
    const v = vistaPorPersona(unirIguales(c))!;
    expect(v.personas.map((p) => p.items.map((i) => [i.itemId, i.cantidad, i.monto, i.falta]))).toEqual([[["1", 2, 200, 200]], [["5", 1, 100, 100]]]);
    expect(v.personas.map((p) => [p.subtotal, p.falta])).toEqual([[300, 300], [200, 200]]);
    expect(v.sinAsignar).toEqual({ total: 200, items: [expect.objectContaining({ cantidad: 2, neto: 200 })] });
  });

  it("lo compartido se une solo con lo compartido entre los mismos, sumando la parte de cada uno", () => {
    const c = {
      ...base,
      items: ["1", "2", "3"].map((id) => cerveza(id)),
      porPersona: {
        personas: [
          { id: "a", nombre: "Ana", subtotal: 200, falta: 200, items: [fila("1", 50), fila("2"), fila("3", 50)] },
          { id: "b", nombre: "Beto", subtotal: 100, falta: 100, items: [fila("1", 50), fila("3", 50)] },
        ],
        sinAsignar: [],
      },
    } as never;
    const v = vistaPorPersona(unirIguales(c))!;
    expect(v.personas.map((p) => p.items.map((i) => [i.cantidad, i.monto, i.compartido]))).toEqual([[[2, 100, true], [1, 100, false]], [[2, 100, true]]]);
  });
});
