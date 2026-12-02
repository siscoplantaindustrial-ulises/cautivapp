// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { MENSAJES_PROMO } from "./_lib/promos";
import { MSG, expectError, expectRejectedUnchanged, setup, type Fixture } from "./_test/access.fixture";

const promos = {
  listar: makeFunctionReference<"query">("promos:listar"),
  obtener: makeFunctionReference<"query">("promos:obtener"),
  crear: makeFunctionReference<"mutation">("promos:crear"),
  actualizar: makeFunctionReference<"mutation">("promos:actualizar"),
  cambiarEstado: makeFunctionReference<"mutation">("promos:cambiarEstado"),
  eliminar: makeFunctionReference<"mutation">("promos:eliminar"),
  vencer: makeFunctionReference<"mutation">("promos:vencer"),
  vistaPreviaPromo: makeFunctionReference<"query">("promos:vistaPreviaPromo"),
};

/** Wall-clock time in Buenos Aires (UTC-3). 2026-11-17 is a Tuesday. */
const ar = (fechaHora: string) => Date.parse(`${fechaHora}:00-03:00`);
const AHORA = ar("2026-11-17T12:00");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
});
afterEach(() => vi.useRealTimers());

async function conCarta() {
  const f = await setup();
  const ids = await f.t.run(async (ctx) => {
    const cat = await ctx.db.insert("categories", { nombre: "Cervezas", orden: 1, activa: true, version: 1 });
    const cat2 = await ctx.db.insert("categories", { nombre: "Postres", orden: 2, activa: true, version: 1 });
    const prod = (nombre: string, categoryId: Id<"categories">, precio: number) =>
      ctx.db.insert("products", { categoryId, nombre, precio, etiquetas: [], sectores: [], controlaStock: false, activo: true, orden: 1, version: 1 });
    return { cat, cat2, ipa: await prod("IPA", cat, 10000), stout: await prod("Stout", cat, 12000), flan: await prod("Flan", cat2, 5000) };
  });
  return { f, ...ids };
}
type Carta = Awaited<ReturnType<typeof conCarta>>;

/** A valid promo input: Tuesdays 20-23 h in November, 20 % off the IPA. */
const entrada = (c: Carta, over: Record<string, unknown> = {}) => ({
  nombre: "Martes de IPA",
  tipo: "porcentaje",
  valor: 20,
  alcance: "producto",
  productIds: [c.ipa],
  vigenciaDesde: "2026-11-01",
  vigenciaHasta: "2026-11-30",
  dias: [2],
  horaDesde: "20:00",
  horaHasta: "23:00",
  ...over,
});

const filas = (f: Fixture) => f.t.run((ctx) => ctx.db.query("promos").collect());
async function rechazada(f: Fixture, call: () => Promise<unknown>, code: string, message?: string) {
  const before = await filas(f);
  await expectRejectedUnchanged(f, call, code, message);
  expect(await filas(f)).toEqual(before);
}
const dueno = (c: Carta) => c.f.as("dueno");
type Creada = { id: Id<"promos">; avisos: { codigo: string; promoId?: string; mensaje: string }[] };
const crear = async (c: Carta, over: Record<string, unknown> = {}) => (await dueno(c).mutation(promos.crear, entrada(c, over))) as Creada;

describe("S1: permisos", () => {
  it("sin promos.manage todo se rechaza y no cambia nada", async () => {
    const c = await conCarta();
    const { id } = await crear(c);
    const llamadas: Array<() => Promise<unknown>> = [
      () => c.f.as("encargado").query(promos.listar, {}),
      () => c.f.as("mozo").query(promos.obtener, { promoId: id }),
      () => c.f.as("encargado").mutation(promos.crear, entrada(c)),
      () => c.f.as("encargado").mutation(promos.actualizar, { promoId: id, ...entrada(c) }),
      () => c.f.as("encargado").mutation(promos.cambiarEstado, { promoId: id, estado: "activa" }),
      () => c.f.as("cocina").query(promos.vistaPreviaPromo, entrada(c)),
    ];
    for (const llamada of llamadas) await rechazada(c.f, llamada, "FORBIDDEN", MSG.noPermission);
    await rechazada(c.f, () => c.f.t.query(promos.listar, {}), "UNAUTHENTICATED");
  });
});

describe("S1 S11: crear, leer, listar", () => {
  it("crea una promo activa (L10) con todos los campos, sin usos, y guarda quién y cuándo", async () => {
    const c = await conCarta();
    const { id, avisos } = await crear(c, { limiteUsos: 50, dias: [5, 2, 2], productIds: [c.ipa, c.ipa] });
    expect(avisos).toEqual([]);
    expect(await dueno(c).query(promos.obtener, { promoId: id })).toMatchObject({
      id,
      nombre: "Martes de IPA",
      tipo: "porcentaje",
      valor: 20,
      alcance: "producto",
      productIds: [c.ipa],
      categoryIds: [],
      vigenciaDesde: "2026-11-01",
      vigenciaHasta: "2026-11-30",
      dias: [2, 5],
      horaDesde: "20:00",
      horaHasta: "23:00",
      limiteUsos: 50,
      usosUsados: 0,
      estado: "activa",
    });
    expect((await filas(c.f))[0]).toMatchObject({ creadoPor: c.f.users.dueno, actualizadoPor: c.f.users.dueno, creadoEn: expect.closeTo(AHORA, -1), actualizadoEn: expect.closeTo(AHORA, -1) });
  });
  it("2x1 guarda valor 0 aunque llegue otro; monto, categoría y cuenta se guardan", async () => {
    const c = await conCarta();
    const a = await crear(c, { tipo: "dosPorUno", valor: 99 });
    const b = await crear(c, { tipo: "monto", valor: 1500, alcance: "categoria", productIds: undefined, categoryIds: [c.cat] });
    const d = await crear(c, { alcance: "cuenta", productIds: [c.ipa] });
    const por = (id: Id<"promos">) => dueno(c).query(promos.obtener, { promoId: id });
    expect(await por(a.id)).toMatchObject({ tipo: "dosPorUno", valor: 0 });
    expect(await por(b.id)).toMatchObject({ tipo: "monto", valor: 1500, categoryIds: [c.cat], productIds: [] });
    expect(await por(d.id)).toMatchObject({ alcance: "cuenta", productIds: [], categoryIds: [] });
  });
  it("lista todas, y filtra por estado", async () => {
    const c = await conCarta();
    const a = await crear(c);
    const b = await crear(c, { nombre: "Otra", dias: [3] });
    await dueno(c).mutation(promos.cambiarEstado, { promoId: b.id, estado: "pausada" });
    expect((await dueno(c).query(promos.listar, {})) as unknown[]).toHaveLength(2);
    const activas = (await dueno(c).query(promos.listar, { estado: "activa" })) as { id: string }[];
    expect(activas.map((p) => p.id)).toEqual([a.id]);
    const pausadas = (await dueno(c).query(promos.listar, { estado: "pausada" })) as { id: string }[];
    expect(pausadas.map((p) => p.id)).toEqual([b.id]);
  });
  it("obtener de una promo que no existe es NOT_FOUND", async () => {
    const c = await conCarta();
    const { id } = await crear(c);
    await c.f.t.run((ctx) => ctx.db.delete(id));
    await expectError(dueno(c).query(promos.obtener, { promoId: id }), "NOT_FOUND");
  });
});

describe("S11: validaciones (lo rechazado no guarda nada)", () => {
  const casos: [string, Record<string, unknown>, string][] = [
    ["nombre vacío", { nombre: "  " }, MENSAJES_PROMO.nombre],
    ["porcentaje 0", { valor: 0 }, MENSAJES_PROMO.porcentaje],
    ["porcentaje 100,01", { valor: 100.01 }, MENSAJES_PROMO.porcentaje],
    ["porcentaje sin valor", { valor: undefined }, MENSAJES_PROMO.porcentaje],
    ["monto 0", { tipo: "monto", valor: 0 }, MENSAJES_PROMO.monto],
    ["monto fraccionario", { tipo: "monto", valor: 10.5 }, MENSAJES_PROMO.monto],
    ["producto sin productos", { productIds: [] }, MENSAJES_PROMO.alcanceProductos],
    ["categoría sin categorías", { alcance: "categoria", categoryIds: [] }, MENSAJES_PROMO.alcanceCategorias],
    ["fecha inexistente", { vigenciaDesde: "2026-02-30" }, MENSAJES_PROMO.fecha],
    ["fecha mal escrita", { vigenciaHasta: "30/11/2026" }, MENSAJES_PROMO.fecha],
    ["vigencia al revés", { vigenciaDesde: "2026-11-30", vigenciaHasta: "2026-11-01" }, MENSAJES_PROMO.vigencia],
    ["sin días", { dias: [] }, MENSAJES_PROMO.dias],
    ["día 7", { dias: [7] }, MENSAJES_PROMO.dias],
    ["hora inválida", { horaDesde: "25:00" }, MENSAJES_PROMO.hora],
    ["horario al revés", { horaDesde: "23:00", horaHasta: "20:00" }, MENSAJES_PROMO.horario],
    ["horario de cero minutos", { horaDesde: "20:00", horaHasta: "20:00" }, MENSAJES_PROMO.horario],
    ["límite 0", { limiteUsos: 0 }, MENSAJES_PROMO.limite],
    ["límite fraccionario", { limiteUsos: 2.5 }, MENSAJES_PROMO.limite],
  ];
  for (const [nombre, over, mensaje] of casos) {
    it(`crear: ${nombre}`, async () => {
      const c = await conCarta();
      await rechazada(c.f, () => dueno(c).mutation(promos.crear, entrada(c, over)), "INVALID_INPUT", mensaje);
    });
  }
  it("porcentaje 1 y 100, hora 23:59 y vigencia de un solo día son válidos", async () => {
    const c = await conCarta();
    await crear(c, { valor: 1 });
    await crear(c, { valor: 100, dias: [3] });
    await crear(c, { horaHasta: "23:59", vigenciaDesde: "2026-11-17", vigenciaHasta: "2026-11-17", dias: [4] });
    expect(await filas(c.f)).toHaveLength(3);
  });
  it("producto o categoría que no existen", async () => {
    const c = await conCarta();
    await c.f.t.run((ctx) => ctx.db.delete(c.flan));
    await c.f.t.run((ctx) => ctx.db.delete(c.cat2));
    await rechazada(c.f, () => dueno(c).mutation(promos.crear, entrada(c, { productIds: [c.ipa, c.flan] })), "INVALID_INPUT", MENSAJES_PROMO.productoInexistente);
    await rechazada(c.f, () => dueno(c).mutation(promos.crear, entrada(c, { alcance: "categoria", categoryIds: [c.cat2] })), "INVALID_INPUT", MENSAJES_PROMO.categoriaInexistente);
  });
  it("actualizar rechaza lo mismo y deja la promo como estaba", async () => {
    const c = await conCarta();
    const { id } = await crear(c);
    await rechazada(c.f, () => dueno(c).mutation(promos.actualizar, { promoId: id, ...entrada(c, { valor: 101 }) }), "INVALID_INPUT", MENSAJES_PROMO.porcentaje);
    await rechazada(c.f, () => dueno(c).mutation(promos.actualizar, { promoId: id, ...entrada(c, { horaDesde: "23:00", horaHasta: "20:00" }) }), "INVALID_INPUT", MENSAJES_PROMO.horario);
  });
});

const auditoria = (f: Fixture) => f.t.run((ctx) => ctx.db.query("auditLog").collect());

describe("auditoría", () => {
  it("crear escribe una fila promos.create con el actor y el estado resultante", async () => {
    const c = await conCarta();
    const { id } = await crear(c);
    const log = await auditoria(c.f);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ accion: "promos.create", entidad: "promos", entidadId: id, userId: c.f.users.dueno, antes: null });
    expect(log[0].despues).toMatchObject({ nombre: "Martes de IPA", tipo: "porcentaje", valor: 20, estado: "activa" });
  });
  it("actualizar escribe promos.update con antes y después", async () => {
    const c = await conCarta();
    const { id } = await crear(c);
    await dueno(c).mutation(promos.actualizar, { promoId: id, ...entrada(c, { valor: 30 }) });
    const log = await auditoria(c.f);
    expect(log.map((a) => a.accion)).toEqual(["promos.create", "promos.update"]);
    expect(log[1]).toMatchObject({ entidad: "promos", entidadId: id, userId: c.f.users.dueno });
    expect(log[1].antes).toMatchObject({ valor: 20 });
    expect(log[1].despues).toMatchObject({ valor: 30 });
  });
  it("lo rechazado no escribe ninguna fila", async () => {
    const c = await conCarta();
    const { id } = await crear(c);
    await expect(dueno(c).mutation(promos.crear, entrada(c, { valor: 0 }))).rejects.toMatchObject({ data: { code: "INVALID_INPUT" } });
    await expect(dueno(c).mutation(promos.actualizar, { promoId: id, ...entrada(c, { valor: 101 }) })).rejects.toMatchObject({ data: { code: "INVALID_INPUT" } });
    await expect(c.f.as("encargado").mutation(promos.crear, entrada(c))).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
    await expect(c.f.as("encargado").mutation(promos.actualizar, { promoId: id, ...entrada(c) })).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
    await c.f.t.run((ctx) => ctx.db.patch(id, { estado: "vencida" }));
    await expect(dueno(c).mutation(promos.actualizar, { promoId: id, ...entrada(c) })).rejects.toMatchObject({ data: { code: "CONFLICT" } });
    expect((await auditoria(c.f)).map((a) => a.accion)).toEqual(["promos.create"]);
  });
});

describe("actualizar", () => {
  it("cambia los campos, conserva estado y usos, y marca quién y cuándo", async () => {
    const c = await conCarta();
    const { id } = await crear(c);
    await c.f.t.run((ctx) => ctx.db.patch(id, { usosUsados: 4 }));
    vi.setSystemTime(AHORA + 60_000);
    await dueno(c).mutation(promos.actualizar, { promoId: id, ...entrada(c, { nombre: "Nuevo", valor: 30, limiteUsos: 10 }) });
    expect((await filas(c.f))[0]).toMatchObject({ nombre: "Nuevo", valor: 30, limiteUsos: 10, usosUsados: 4, estado: "activa", creadoEn: expect.closeTo(AHORA, -1), actualizadoEn: AHORA + 60_000 });
  });
  it("sacar el límite lo elimina", async () => {
    const c = await conCarta();
    const { id } = await crear(c, { limiteUsos: 5 });
    await dueno(c).mutation(promos.actualizar, { promoId: id, ...entrada(c) });
    expect((await filas(c.f))[0].limiteUsos).toBeUndefined();
  });
  it("una promo vencida no se edita; una inexistente es NOT_FOUND", async () => {
    const c = await conCarta();
    const { id } = await crear(c);
    await c.f.t.run((ctx) => ctx.db.patch(id, { estado: "vencida" }));
    await rechazada(c.f, () => dueno(c).mutation(promos.actualizar, { promoId: id, ...entrada(c, { nombre: "X" }) }), "CONFLICT", MENSAJES_PROMO.vencidaNoSeEdita);
    await c.f.t.run((ctx) => ctx.db.delete(id));
    await rechazada(c.f, () => dueno(c).mutation(promos.actualizar, { promoId: id, ...entrada(c) }), "NOT_FOUND");
  });
});

describe("S11: aviso al guardar (no bloquea)", () => {
  it("superpuesta con otra del mismo producto, día y horario: avisa y guarda igual", async () => {
    const c = await conCarta();
    const a = await crear(c, { nombre: "Primera" });
    const b = await crear(c, { nombre: "Segunda", horaDesde: "22:00", horaHasta: "23:30" });
    expect(b.avisos).toEqual([expect.objectContaining({ codigo: "superpuesta", promoId: a.id, mensaje: expect.stringContaining("Primera") })]);
    expect(await filas(c.f)).toHaveLength(2);
  });
  it("superpuesta por categoría y por cuenta", async () => {
    const c = await conCarta();
    await crear(c);
    const porCategoria = await crear(c, { alcance: "categoria", categoryIds: [c.cat], horaDesde: "21:00" });
    expect(porCategoria.avisos.map((a) => a.codigo)).toEqual(["superpuesta"]);
    const cuenta = await crear(c, { alcance: "cuenta", horaDesde: "22:30" });
    expect(cuenta.avisos.map((a) => a.codigo)).toEqual(["superpuesta", "superpuesta"]);
  });
  it("no avisa si cambia el día, el horario, la vigencia o el producto", async () => {
    const c = await conCarta();
    await crear(c);
    for (const over of [{ dias: [4] }, { horaDesde: "10:00", horaHasta: "12:00" }, { vigenciaDesde: "2027-01-01", vigenciaHasta: "2027-01-31" }, { productIds: [c.flan] }]) {
      expect((await crear(c, over)).avisos, JSON.stringify(over)).toEqual([]);
    }
  });
  it("no avisa contra una vencida ni contra sí misma al actualizar", async () => {
    const c = await conCarta();
    const a = await crear(c);
    const b = await crear(c, { nombre: "B" });
    await c.f.t.run((ctx) => ctx.db.patch(a.id, { estado: "vencida" }));
    const r = (await dueno(c).mutation(promos.actualizar, { promoId: b.id, ...entrada(c, { nombre: "B" }) })) as { avisos: unknown[] };
    expect(r.avisos).toEqual([]);
  });
  it("una promo que deja un producto gratis avisa (100 %, monto mayor al precio); 2x1 no", async () => {
    const c = await conCarta();
    const a = await crear(c, { valor: 100 });
    expect(a.avisos).toEqual([expect.objectContaining({ codigo: "regala", mensaje: expect.stringContaining("IPA") })]);
    const b = await crear(c, { tipo: "monto", valor: 50000, dias: [3] });
    expect(b.avisos.map((x) => x.codigo)).toEqual(["regala"]);
    expect((await crear(c, { tipo: "dosPorUno", dias: [4] })).avisos).toEqual([]);
    expect(await filas(c.f)).toHaveLength(3);
  });
});

describe("S11: vista previa al guardar", () => {
  type Previa = { ejemplos: { productId: string; nombre: string; precioLista: number; precioUnaUnidad: number; totalDosUnidades: number; totalDosUnidadesLista: number; gratis: boolean }[]; avisos: unknown[] };
  const previa = async (c: Carta, over: Record<string, unknown> = {}) => (await dueno(c).query(promos.vistaPreviaPromo, entrada(c, over))) as Previa;
  it("porcentaje: precio con promo de una y dos unidades de los productos de la promo, sin guardar nada", async () => {
    const c = await conCarta();
    const r = await previa(c);
    expect(r.ejemplos).toEqual([{ productId: c.ipa, nombre: "IPA", precioLista: 10000, precioUnaUnidad: 8000, totalDosUnidades: 16000, totalDosUnidadesLista: 20000, gratis: false }]);
    expect(r.avisos).toEqual([]);
    expect(await filas(c.f)).toHaveLength(0);
  });
  it("categoría, cuenta, 2x1 y monto; marca lo que queda gratis", async () => {
    const c = await conCarta();
    const cat = await previa(c, { alcance: "categoria", categoryIds: [c.cat] });
    expect(cat.ejemplos.map((e) => e.nombre).sort()).toEqual(["IPA", "Stout"]);
    expect((await previa(c, { alcance: "cuenta" })).ejemplos.map((e) => e.nombre).sort()).toEqual(["Flan", "IPA", "Stout"]);
    expect((await previa(c, { tipo: "dosPorUno" })).ejemplos[0]).toMatchObject({ precioUnaUnidad: 10000, totalDosUnidades: 10000, gratis: false });
    expect((await previa(c, { tipo: "monto", valor: 15000 })).ejemplos[0]).toMatchObject({ precioUnaUnidad: 0, totalDosUnidades: 0, gratis: true });
  });
  it("trae los avisos y valida igual que guardar", async () => {
    const c = await conCarta();
    await crear(c);
    expect((await previa(c)).avisos).toHaveLength(1);
    await expectError(dueno(c).query(promos.vistaPreviaPromo, entrada(c, { valor: 0 })), "INVALID_INPUT", MENSAJES_PROMO.porcentaje);
  });
});

const programadas = (c: Carta) => c.f.t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
type Estado = "borrador" | "activa" | "pausada" | "vencida";
/** A promo left in `estado` (a legacy borrador or a vencida cannot be reached through the API any more). */
const enEstado = async (c: Carta, estado: Estado, over: Record<string, unknown> = {}) => {
  const { id } = await crear(c, over);
  if (estado !== "activa") await c.f.t.run((ctx) => ctx.db.patch(id, { estado }));
  return id;
};
const log = (f: Fixture) => f.t.run((ctx) => ctx.db.query("auditLog").collect());

describe("L10 S11: guardar activa la promo", () => {
  it("crear la deja activa, programa su vencimiento al fin de la vigencia y la auditoría la refleja activa", async () => {
    const c = await conCarta();
    const { id, avisos } = await crear(c);
    expect(avisos).toEqual([]);
    expect((await filas(c.f))[0]).toMatchObject({ _id: id, estado: "activa" });
    const prog = await programadas(c);
    expect(prog).toHaveLength(1);
    // 2026-12-01T00:00 in the bar (UTC-3).
    expect(prog[0].scheduledTime).toBe(Date.parse("2026-12-01T03:00:00Z"));
    const filasLog = await log(c.f);
    expect(filasLog.map((a) => a.accion)).toEqual(["promos.create"]);
    expect(filasLog[0].antes).toBeNull();
    expect(filasLog[0].despues).toMatchObject({ estado: "activa" });
  });
  it("crear sigue devolviendo los avisos", async () => {
    const c = await conCarta();
    await crear(c);
    expect((await crear(c, { nombre: "Otra" })).avisos.map((a) => a.codigo)).toEqual(["superpuesta"]);
  });
  it("actualizar una pausada la deja pausada", async () => {
    const c = await conCarta();
    const id = await enEstado(c, "pausada");
    await dueno(c).mutation(promos.actualizar, { promoId: id, ...entrada(c, { valor: 30 }) });
    expect((await filas(c.f))[0]).toMatchObject({ estado: "pausada", valor: 30 });
  });
  it("actualizar una activa la deja activa", async () => {
    const c = await conCarta();
    const { id } = await crear(c);
    await dueno(c).mutation(promos.actualizar, { promoId: id, ...entrada(c, { valor: 30 }) });
    expect((await filas(c.f))[0]).toMatchObject({ estado: "activa", valor: 30 });
  });
  it("un borrador heredado pasa a activa al guardarlo y programa su vencimiento", async () => {
    const c = await conCarta();
    const id = await enEstado(c, "borrador");
    const antes = (await programadas(c)).length;
    await dueno(c).mutation(promos.actualizar, { promoId: id, ...entrada(c, { valor: 30 }) });
    expect((await filas(c.f))[0]).toMatchObject({ estado: "activa", valor: 30 });
    expect(await programadas(c)).toHaveLength(antes + 1);
    const ultima = (await log(c.f)).at(-1)!;
    expect(ultima.accion).toBe("promos.update");
    expect(ultima.antes).toMatchObject({ estado: "borrador" });
    expect(ultima.despues).toMatchObject({ estado: "activa" });
  });
});

describe("S14: eliminar (borrado lógico)", () => {
  const eliminar = (c: Carta, id: Id<"promos">) => dueno(c).mutation(promos.eliminar, { promoId: id });
  for (const estado of ["activa", "pausada", "vencida", "borrador"] as const) {
    it(`se puede borrar desde ${estado}: queda marcada, con quién y cuándo, y se audita con antes`, async () => {
      const c = await conCarta();
      const id = await enEstado(c, estado);
      vi.setSystemTime(AHORA + 5000);
      await eliminar(c, id);
      expect((await filas(c.f))[0]).toMatchObject({ _id: id, estado, eliminada: true, eliminadaEn: AHORA + 5000, eliminadaPor: c.f.users.dueno });
      const ultima = (await log(c.f)).at(-1)!;
      expect(ultima).toMatchObject({ accion: "promos.delete", entidad: "promos", entidadId: id, userId: c.f.users.dueno });
      expect(ultima.antes).toMatchObject({ id, estado, nombre: "Martes de IPA" });
    });
  }
  it("sin promos.manage se rechaza y no cambia nada", async () => {
    const c = await conCarta();
    const { id } = await crear(c);
    const antesLog = await log(c.f);
    await rechazada(c.f, () => c.f.as("encargado").mutation(promos.eliminar, { promoId: id }), "FORBIDDEN", MSG.noPermission);
    await rechazada(c.f, () => c.f.t.mutation(promos.eliminar, { promoId: id }), "UNAUTHENTICATED");
    expect(await log(c.f)).toEqual(antesLog);
  });
  it("desaparece de listar (con y sin filtro de estado) y obtener es NOT_FOUND", async () => {
    const c = await conCarta();
    const a = await crear(c);
    const b = await crear(c, { nombre: "Otra", dias: [3] });
    await eliminar(c, a.id);
    expect(((await dueno(c).query(promos.listar, {})) as { id: string }[]).map((p) => p.id)).toEqual([b.id]);
    expect((await dueno(c).query(promos.listar, { estado: "activa" })) as unknown[]).toHaveLength(1);
    await expectError(dueno(c).query(promos.obtener, { promoId: a.id }), "NOT_FOUND");
  });
  it("ya no cuenta en los avisos de superposición, ni al guardar ni en la vista previa", async () => {
    const c = await conCarta();
    const a = await crear(c);
    await eliminar(c, a.id);
    expect((await crear(c, { nombre: "Nueva" })).avisos).toEqual([]);
    const previa = (await dueno(c).query(promos.vistaPreviaPromo, entrada(c, { nombre: "Otra" }))) as { avisos: unknown[] };
    // Only "Nueva" warns; the deleted one does not.
    expect(previa.avisos).toEqual([expect.objectContaining({ mensaje: expect.stringContaining("Nueva") })]);
  });
  it("editar, cambiar de estado o borrar de nuevo una borrada se rechaza y no cambia nada", async () => {
    const c = await conCarta();
    const { id } = await crear(c);
    await eliminar(c, id);
    const antesLog = await log(c.f);
    await rechazada(c.f, () => dueno(c).mutation(promos.actualizar, { promoId: id, ...entrada(c, { nombre: "X" }) }), "NOT_FOUND");
    for (const estado of ["pausada", "activa", "vencida"] as const) await rechazada(c.f, () => dueno(c).mutation(promos.cambiarEstado, { promoId: id, estado }), "NOT_FOUND");
    await rechazada(c.f, () => eliminar(c, id), "NOT_FOUND");
    expect(await log(c.f)).toEqual(antesLog);
  });
  it("el vencimiento programado de una borrada no hace nada (ni la vence ni audita)", async () => {
    const c = await conCarta();
    const { id } = await crear(c, { vigenciaHasta: "2026-11-17" });
    await eliminar(c, id);
    vi.setSystemTime(ar("2026-11-19T10:00"));
    await c.f.t.mutation(promos.vencer, { recordId: id });
    expect((await filas(c.f))[0]).toMatchObject({ estado: "activa", eliminada: true });
    expect((await log(c.f)).map((a) => a.accion)).toEqual(["promos.create", "promos.delete"]);
  });
  it("borrar una no toca a las otras", async () => {
    const c = await conCarta();
    const a = await crear(c);
    const b = await crear(c, { nombre: "Otra", dias: [3] });
    await eliminar(c, a.id);
    expect((await filas(c.f)).find((p) => p._id === b.id)).toMatchObject({ estado: "activa" });
    expect((await filas(c.f)).find((p) => p._id === b.id)!.eliminada).toBeUndefined();
  });
});
