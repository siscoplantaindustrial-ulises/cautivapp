// @vitest-environment edge-runtime
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeFunctionReference } from "convex/server";
import type { Id } from "./_generated/dataModel";
import { expectError, MSG, setup, type Fixture } from "./_test/access.fixture";
import { carta, categoria, producto } from "./_test/carta.helper";

/**
 * venta-rapida T2 (S1-S3, S5, S7, S9): the bar counter. One open shift (turno) at a time;
 * each tap is one mutation; prices are snapshotted into the shift; history of closed shifts.
 * Money is integer cents (`products.precio`): $ 8.500 = 850000.
 */

type Linea = { productId: Id<"products">; nombre: string; categoria: string; precioUnitario: number; cantidad: number; subtotal: number };
type Persona = { _id: Id<"users">; nombre: string } | null;
type Turno = { turnoId: Id<"ventaRapidaTurnos">; abiertoEn: number; abiertoPor: Persona; lineas: Linea[]; total: number; cantidadItems: number; puedeDeshacer: boolean };
type Detalle = Omit<Turno, "puedeDeshacer"> & { cerradoEn: number; cerradoPor: Persona };
type Resumen = { turnoId: Id<"ventaRapidaTurnos">; abiertoEn: number; cerradoEn: number; total: number; cantidadItems: number; abiertoPor: Persona; cerradoPor: Persona };

const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Record<string, unknown>, R>(`ventaRapida:${name}`);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Record<string, unknown>, R>(`ventaRapida:${name}`);
const api = {
  abrir: mut<{ turnoId: Id<"ventaRapidaTurnos"> }>("abrir"),
  agregar: mut<null>("agregar"),
  quitar: mut<null>("quitar"),
  deshacer: mut<null>("deshacer"),
  cerrar: mut<{ turnoId: Id<"ventaRapidaTurnos"> }>("cerrar"),
  actual: qry<Turno | null>("actual"),
  carta: qry<{ categoryId: Id<"categories">; nombre: string; productos: { _id: Id<"products">; nombre: string; precio: number; fotoUrl: string | null; disponible: boolean }[] }[]>("carta"),
  historial: qry<{ page: Resumen[]; isDone: boolean; continueCursor: string }>("historial"),
  detalle: qry<Detalle>("detalle"),
};

const MSG_VR = {
  yaAbierto: "Ya hay un turno de venta rápida abierto.",
  sinTurno: "No hay un turno de venta rápida abierto.",
  sinProducto: "Ese producto no está en la carta.",
  fueraDelTicket: "Ese producto no está en el ticket.",
  nadaParaDeshacer: "No hay nada para deshacer.",
} as const;

const T0 = Date.UTC(2026, 10, 25, 15, 30);
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});
afterEach(() => vi.useRealTimers());

/** Bar with two products: A "Milanesa" $ 8.500 (Platos) and B "Agua" $ 1.800 (Bebidas). */
async function barra() {
  const f = await setup();
  const platos = await categoria(f, "Platos");
  const bebidas = await categoria(f, "Bebidas");
  const a = await producto(f, platos, { nombre: "Milanesa", precio: 850000 });
  const b = await producto(f, bebidas, { nombre: "Agua", precio: 180000 });
  return { f, platos, bebidas, a, b };
}

const turnos = (f: Fixture) => f.t.run((ctx) => ctx.db.query("ventaRapidaTurnos").collect());
const estado = async (f: Fixture) => ({ turnos: await turnos(f), auditLog: await f.t.run((ctx) => ctx.db.query("auditLog").collect()) });
const actual = (f: Fixture) => f.as("encargado").query(api.actual, {});

/** Rejected with `code`/`message` and the shift data exactly as before. */
async function rechazado(f: Fixture, call: () => Promise<unknown>, code: string, message?: string) {
  const antes = await estado(f);
  await expectError(call(), code, message);
  expect(await estado(f)).toEqual(antes);
}

describe("permission: quickSales.manage (Risk item 2)", () => {
  it("every function rejects anonymous callers and staff without the permission, changing nothing", async () => {
    const { f, a } = await barra();
    await f.as("encargado").mutation(api.abrir, {});
    await f.as("encargado").mutation(api.agregar, { productId: a });
    const cerrado = (await f.as("dueno").mutation(api.cerrar, {})).turnoId;
    await f.as("encargado").mutation(api.abrir, {});
    const todas: [string, (c: Pick<Fixture["t"], "query" | "mutation">) => Promise<unknown>][] = [
      ["abrir", (c) => c.mutation(api.abrir, {})],
      ["agregar", (c) => c.mutation(api.agregar, { productId: a })],
      ["quitar", (c) => c.mutation(api.quitar, { productId: a })],
      ["deshacer", (c) => c.mutation(api.deshacer, {})],
      ["cerrar", (c) => c.mutation(api.cerrar, {})],
      ["actual", (c) => c.query(api.actual, {})],
      ["carta", (c) => c.query(api.carta, {})],
      ["historial", (c) => c.query(api.historial, { paginationOpts: { numItems: 5, cursor: null } })],
      ["detalle", (c) => c.query(api.detalle, { turnoId: cerrado })],
    ];
    for (const [, llamar] of todas) {
      await rechazado(f, () => llamar(f.t), "UNAUTHENTICATED");
      for (const quien of ["mozo", "cocina"] as const) {
        await rechazado(f, () => llamar(f.as(quien)), "FORBIDDEN", MSG.noPermission);
      }
    }
  });

  it("a deactivated encargado is rejected (NOT_FOUND, as resolveMember) and nothing is written", async () => {
    const { f, a } = await barra();
    await f.as("dueno").mutation(api.abrir, {});
    await f.as("dueno").mutation(api.agregar, { productId: a });
    await f.t.run((ctx) => ctx.db.patch(f.memberships.encargado, { estado: "desactivada" }));
    const baja = () => f.as("encargado");
    await rechazado(f, () => baja().mutation(api.agregar, { productId: a }), "NOT_FOUND");
    await rechazado(f, () => baja().mutation(api.cerrar, {}), "NOT_FOUND");
    await rechazado(f, () => baja().mutation(api.abrir, {}), "NOT_FOUND");
    await rechazado(f, () => baja().query(api.actual, {}), "NOT_FOUND");
    expect((await turnos(f)).map((t) => [t.estado, t.cantidadItems])).toEqual([["abierto", 1]]);
  });

  it("the encargado and the dueno hold it; mozo and cocina do not", async () => {
    const f = await setup();
    const roles = await f.t.run((ctx) => ctx.db.query("roles").collect());
    const tiene = (clave: string) => roles.find((r) => r.clave === clave)!.permisos.includes("quickSales.manage");
    expect([tiene("dueno"), tiene("encargado"), tiene("mozo"), tiene("cocina")]).toEqual([true, true, false, false]);
  });

  it("a permission granted as an extra lets a mozo operate the counter", async () => {
    const { f } = await barra();
    await f.t.run((ctx) => ctx.db.patch(f.memberships.mozo, { permisosExtra: ["quickSales.manage"] }));
    await f.as("mozo").mutation(api.abrir, {});
    expect(await f.as("mozo").query(api.actual, {})).not.toBeNull();
  });
});

describe("S9: abrir", () => {
  it("opens the shift with who and when, empty", async () => {
    const { f } = await barra();
    expect(await actual(f)).toBeNull();
    vi.setSystemTime(T0 + 1000);
    const { turnoId } = await f.as("encargado").mutation(api.abrir, {});
    expect(await actual(f)).toEqual({
      turnoId,
      abiertoEn: T0 + 1000,
      abiertoPor: { _id: f.users.encargado, nombre: "encargado" },
      lineas: [],
      total: 0,
      cantidadItems: 0,
      puedeDeshacer: false,
    });
  });

  it("opening while one is open is a CONFLICT and changes nothing", async () => {
    const { f, a } = await barra();
    await f.as("encargado").mutation(api.abrir, {});
    await f.as("encargado").mutation(api.agregar, { productId: a });
    await rechazado(f, () => f.as("dueno").mutation(api.abrir, {}), "CONFLICT", MSG_VR.yaAbierto);
    expect((await actual(f))!.cantidadItems).toBe(1);
  });

  it("two simultaneous opens leave exactly one open shift", async () => {
    const { f } = await barra();
    const r = await Promise.allSettled([f.as("encargado").mutation(api.abrir, {}), f.as("dueno").mutation(api.abrir, {})]);
    expect(r.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((await turnos(f)).filter((t) => t.estado === "abierto")).toHaveLength(1);
  });

  it("a new shift can be opened after closing the previous one", async () => {
    const { f } = await barra();
    await f.as("encargado").mutation(api.abrir, {});
    await f.as("encargado").mutation(api.cerrar, {});
    expect(await actual(f)).toBeNull();
    const { turnoId } = await f.as("encargado").mutation(api.abrir, {});
    expect((await actual(f))!.turnoId).toBe(turnoId);
    expect(await turnos(f)).toHaveLength(2);
  });
});

describe("S1: carta de venta rápida", () => {
  it("lists active categories in order with their active products and prices in cents", async () => {
    const { f, platos, bebidas, a, b } = await barra();
    const oculta = await categoria(f, "Oculta");
    await producto(f, oculta, { nombre: "Fantasma", precio: 100 });
    await f.as("dueno").mutation(carta.categories.setActiva, { categoryId: oculta, activa: false });
    const inactivo = await producto(f, platos, { nombre: "Retirado", precio: 100 });
    await f.as("dueno").mutation(carta.products.setActivo, { productId: inactivo, activo: false });
    await categoria(f, "Sin platos");
    const r = await f.as("encargado").query(api.carta, {});
    expect(r).toEqual([
      { categoryId: platos, nombre: "Platos", productos: [{ _id: a, nombre: "Milanesa", precio: 850000, fotoUrl: null, disponible: true }] },
      { categoryId: bebidas, nombre: "Bebidas", productos: [{ _id: b, nombre: "Agua", precio: 180000, fotoUrl: null, disponible: true }] },
    ]);
  });

  it("a sold-out product stays in the grid flagged as not disponible, and can still be sold", async () => {
    const { f, a } = await barra();
    await f.as("encargado").mutation(makeFunctionReference<"mutation">("disponibilidad:marcarAgotado"), { productId: a, hastaNuevoAviso: true });
    const r = await f.as("encargado").query(api.carta, {});
    expect(r[0].productos[0]).toMatchObject({ _id: a, disponible: false });
    await f.as("encargado").mutation(api.abrir, {});
    await f.as("encargado").mutation(api.agregar, { productId: a });
    expect((await actual(f))!.cantidadItems).toBe(1);
  });
});

describe("S2 S3: agregar and totals", () => {
  it("2 × A ($ 8.500) + 1 × B ($ 1.800) = $ 18.800 and 3 items, lines in order of first tap", async () => {
    const { f, a, b } = await barra();
    const m = f.as("encargado");
    await m.mutation(api.abrir, {});
    await m.mutation(api.agregar, { productId: a });
    await m.mutation(api.agregar, { productId: b });
    await m.mutation(api.agregar, { productId: a });
    const t = (await actual(f))!;
    expect(t.lineas).toEqual([
      { productId: a, nombre: "Milanesa", categoria: "Platos", precioUnitario: 850000, cantidad: 2, subtotal: 1700000 },
      { productId: b, nombre: "Agua", categoria: "Bebidas", precioUnitario: 180000, cantidad: 1, subtotal: 180000 },
    ]);
    expect(t.total).toBe(1880000);
    expect(t.cantidadItems).toBe(3);
    expect(t.puedeDeshacer).toBe(true);
  });

  it("taps from two devices at once lose no unit", async () => {
    const { f, a } = await barra();
    await f.as("encargado").mutation(api.abrir, {});
    await Promise.all([
      f.as("encargado").mutation(api.agregar, { productId: a }),
      f.as("dueno").mutation(api.agregar, { productId: a }),
      f.as("encargado").mutation(api.agregar, { productId: a }),
    ]);
    expect((await actual(f))!).toMatchObject({ cantidadItems: 3, total: 2550000 });
  });

  it("the price is snapshotted: a later menu change alters neither the open nor the closed shift", async () => {
    const { f, a } = await barra();
    const m = f.as("encargado");
    await m.mutation(api.abrir, {});
    await m.mutation(api.agregar, { productId: a });
    await f.as("dueno").mutation(carta.products.actualizar, { productId: a, versionVista: 1, precio: 990000, nombre: "Milanesa XL" });
    await m.mutation(api.agregar, { productId: a });
    const abierto = (await actual(f))!;
    expect(abierto.lineas[0]).toMatchObject({ nombre: "Milanesa", precioUnitario: 850000, cantidad: 2, subtotal: 1700000 });
    expect(abierto.total).toBe(1700000);
    const { turnoId } = await m.mutation(api.cerrar, {});
    await f.as("dueno").mutation(carta.products.actualizar, { productId: a, versionVista: 2, precio: 1200000 });
    expect(await m.query(api.detalle, { turnoId })).toMatchObject({ total: 1700000, lineas: [{ precioUnitario: 850000, cantidad: 2 }] });
  });

  it("with no open shift it fails with INVALID_TRANSITION and changes nothing", async () => {
    const { f, a } = await barra();
    await rechazado(f, () => f.as("encargado").mutation(api.agregar, { productId: a }), "INVALID_TRANSITION", MSG_VR.sinTurno);
  });

  it("a deleted, inactive or hidden-category product is NOT_FOUND and the shift is unchanged", async () => {
    const { f, platos, a, b } = await barra();
    await f.as("encargado").mutation(api.abrir, {});
    await f.as("encargado").mutation(api.agregar, { productId: b });
    const borrado = await producto(f, platos, { nombre: "Borrado", precio: 100 });
    await f.t.run((ctx) => ctx.db.delete(borrado));
    await rechazado(f, () => f.as("encargado").mutation(api.agregar, { productId: borrado }), "NOT_FOUND", MSG_VR.sinProducto);
    await f.as("dueno").mutation(carta.products.setActivo, { productId: a, activo: false });
    await rechazado(f, () => f.as("encargado").mutation(api.agregar, { productId: a }), "NOT_FOUND", MSG_VR.sinProducto);
    await f.as("dueno").mutation(carta.products.setActivo, { productId: a, activo: true });
    await f.as("dueno").mutation(carta.categories.setActiva, { categoryId: platos, activa: false });
    await rechazado(f, () => f.as("encargado").mutation(api.agregar, { productId: a }), "NOT_FOUND", MSG_VR.sinProducto);
    expect((await actual(f))!.cantidadItems).toBe(1);
  });
});

describe("S7: quitar and deshacer", () => {
  it("quitar takes one unit; the line disappears at 0", async () => {
    const { f, a, b } = await barra();
    const m = f.as("encargado");
    await m.mutation(api.abrir, {});
    await m.mutation(api.agregar, { productId: a });
    await m.mutation(api.agregar, { productId: a });
    await m.mutation(api.agregar, { productId: b });
    await m.mutation(api.quitar, { productId: a });
    expect((await actual(f))!).toMatchObject({ cantidadItems: 2, total: 1030000, lineas: [{ productId: a, cantidad: 1 }, { productId: b, cantidad: 1 }] });
    await m.mutation(api.quitar, { productId: a });
    expect((await actual(f))!).toMatchObject({ cantidadItems: 1, total: 180000, lineas: [{ productId: b, cantidad: 1 }] });
  });

  it("quitar of a product that is not in the ticket is NOT_FOUND and changes nothing", async () => {
    const { f, a, b } = await barra();
    await f.as("encargado").mutation(api.abrir, {});
    await f.as("encargado").mutation(api.agregar, { productId: b });
    await rechazado(f, () => f.as("encargado").mutation(api.quitar, { productId: a }), "NOT_FOUND", MSG_VR.fueraDelTicket);
    await f.as("encargado").mutation(api.quitar, { productId: b });
    await rechazado(f, () => f.as("encargado").mutation(api.quitar, { productId: b }), "NOT_FOUND", MSG_VR.fueraDelTicket);
  });

  it("quitar with no open shift is INVALID_TRANSITION", async () => {
    const { f, a } = await barra();
    await rechazado(f, () => f.as("encargado").mutation(api.quitar, { productId: a }), "INVALID_TRANSITION", MSG_VR.sinTurno);
  });

  it("deshacer walks back through the adds, most recent first", async () => {
    const { f, a, b } = await barra();
    const m = f.as("encargado");
    await m.mutation(api.abrir, {});
    for (const p of [a, b, a]) await m.mutation(api.agregar, { productId: p });
    await m.mutation(api.deshacer, {});
    expect((await actual(f))!).toMatchObject({ cantidadItems: 2, total: 1030000, lineas: [{ productId: a, cantidad: 1 }, { productId: b, cantidad: 1 }] });
    await m.mutation(api.deshacer, {});
    expect((await actual(f))!).toMatchObject({ cantidadItems: 1, total: 850000, lineas: [{ productId: a, cantidad: 1 }] });
    await m.mutation(api.deshacer, {});
    expect((await actual(f))!).toMatchObject({ cantidadItems: 0, total: 0, lineas: [], puedeDeshacer: false });
  });

  it("deshacer skips an add already taken off by quitar", async () => {
    const { f, a, b } = await barra();
    const m = f.as("encargado");
    await m.mutation(api.abrir, {});
    for (const p of [a, b]) await m.mutation(api.agregar, { productId: p });
    await m.mutation(api.quitar, { productId: b });
    await m.mutation(api.deshacer, {});
    expect((await actual(f))!).toMatchObject({ cantidadItems: 0, lineas: [] });
  });

  it("deshacer with nothing to undo is INVALID_TRANSITION and changes nothing", async () => {
    const { f, a } = await barra();
    await rechazado(f, () => f.as("encargado").mutation(api.deshacer, {}), "INVALID_TRANSITION", MSG_VR.sinTurno);
    await f.as("encargado").mutation(api.abrir, {});
    await rechazado(f, () => f.as("encargado").mutation(api.deshacer, {}), "INVALID_TRANSITION", MSG_VR.nadaParaDeshacer);
    await f.as("encargado").mutation(api.agregar, { productId: a });
    await f.as("encargado").mutation(api.deshacer, {});
    await rechazado(f, () => f.as("encargado").mutation(api.deshacer, {}), "INVALID_TRANSITION", MSG_VR.nadaParaDeshacer);
  });
});

describe("S4 S5: cerrar, historial and detalle", () => {
  it("closes with who and when, freezing lines, total and item count; the current shift becomes null", async () => {
    const { f, a, b } = await barra();
    await f.as("encargado").mutation(api.abrir, {});
    for (const p of [a, b, a]) await f.as("encargado").mutation(api.agregar, { productId: p });
    const { abiertoEn } = (await actual(f))!;
    vi.setSystemTime(T0 + 60_000);
    const { turnoId } = await f.as("dueno").mutation(api.cerrar, {});
    expect(await actual(f)).toBeNull();
    expect(await f.as("encargado").query(api.detalle, { turnoId })).toEqual({
      turnoId,
      abiertoEn,
      abiertoPor: { _id: f.users.encargado, nombre: "encargado" },
      cerradoEn: T0 + 60_000,
      cerradoPor: { _id: f.users.dueno, nombre: "dueno" },
      lineas: [
        { productId: a, nombre: "Milanesa", categoria: "Platos", precioUnitario: 850000, cantidad: 2, subtotal: 1700000 },
        { productId: b, nombre: "Agua", categoria: "Bebidas", precioUnitario: 180000, cantidad: 1, subtotal: 180000 },
      ],
      total: 1880000,
      cantidadItems: 3,
    });
  });

  it("a closed shift accepts no more changes", async () => {
    const { f, a } = await barra();
    await f.as("encargado").mutation(api.abrir, {});
    await f.as("encargado").mutation(api.agregar, { productId: a });
    await f.as("encargado").mutation(api.cerrar, {});
    for (const call of [
      () => f.as("encargado").mutation(api.agregar, { productId: a }),
      () => f.as("encargado").mutation(api.quitar, { productId: a }),
      () => f.as("encargado").mutation(api.deshacer, {}),
      () => f.as("encargado").mutation(api.cerrar, {}),
    ]) {
      await rechazado(f, call, "INVALID_TRANSITION", MSG_VR.sinTurno);
    }
  });

  it("closing an empty shift is allowed (so a mistaken Abrir can be left); it shows as 0 in the history", async () => {
    const { f } = await barra();
    await f.as("encargado").mutation(api.abrir, {});
    const { turnoId } = await f.as("encargado").mutation(api.cerrar, {});
    expect(await f.as("encargado").query(api.detalle, { turnoId })).toMatchObject({ lineas: [], total: 0, cantidadItems: 0 });
  });

  it("history lists closed shifts newest first, without the open one, paginated", async () => {
    const { f, a, b } = await barra();
    const m = f.as("encargado");
    const ids: Id<"ventaRapidaTurnos">[] = [];
    for (const [k, p] of [a, b, a].entries()) {
      vi.setSystemTime(T0 + k * 86_400_000);
      await m.mutation(api.abrir, {});
      await m.mutation(api.agregar, { productId: p });
      vi.setSystemTime(T0 + k * 86_400_000 + 3_600_000);
      ids.push((await f.as(k === 1 ? "dueno" : "encargado").mutation(api.cerrar, {})).turnoId);
    }
    vi.setSystemTime(T0 + 5 * 86_400_000);
    await m.mutation(api.abrir, {});
    const primera = await m.query(api.historial, { paginationOpts: { numItems: 2, cursor: null } });
    expect(primera.page.map((t) => t.turnoId)).toEqual([ids[2], ids[1]]);
    expect(primera.isDone).toBe(false);
    expect(primera.page[0]).toEqual({
      turnoId: ids[2],
      abiertoEn: T0 + 2 * 86_400_000,
      cerradoEn: T0 + 2 * 86_400_000 + 3_600_000,
      total: 850000,
      cantidadItems: 1,
      abiertoPor: { _id: f.users.encargado, nombre: "encargado" },
      cerradoPor: { _id: f.users.encargado, nombre: "encargado" },
    });
    expect(primera.page[1]).toMatchObject({ total: 180000, cerradoPor: { _id: f.users.dueno, nombre: "dueno" } });
    const resto = await m.query(api.historial, { paginationOpts: { numItems: 2, cursor: primera.continueCursor } });
    expect(resto.page.map((t) => t.turnoId)).toEqual([ids[0]]);
    expect(resto.isDone).toBe(true);
  });

  it("detalle of an open shift or of an unknown id is NOT_FOUND", async () => {
    const { f } = await barra();
    const { turnoId } = await f.as("encargado").mutation(api.abrir, {});
    await expectError(f.as("encargado").query(api.detalle, { turnoId }), "NOT_FOUND");
    await expectError(f.as("encargado").query(api.detalle, { turnoId: "no-es-un-id" }), "NOT_FOUND");
  });
});

describe("no audit rows for the counter", () => {
  it("shift operations write nothing to the audit ledger (the shift records who and when)", async () => {
    const { f, a } = await barra();
    const antes = (await f.t.run((ctx) => ctx.db.query("auditLog").collect())).length;
    await f.as("encargado").mutation(api.abrir, {});
    await f.as("encargado").mutation(api.agregar, { productId: a });
    await f.as("encargado").mutation(api.cerrar, {});
    expect((await f.t.run((ctx) => ctx.db.query("auditLog").collect())).length).toBe(antes);
  });
});
