// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { setup, type Fixture } from "./_test/access.fixture";

const vigentes = makeFunctionReference<"query">("promosPublicas:vigentes");

/** Wall-clock time in Buenos Aires (UTC-3). 2026-11-17 is a Tuesday. */
const ar = (fechaHora: string) => Date.parse(`${fechaHora}:00-03:00`);
const reloj = (ms: number) => vi.setSystemTime(ms);
// The fake clock is installed before the fixture is built and starts early: convex-test ignores a clock moved back.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  reloj(Date.parse("2026-11-01T00:00:00Z"));
});
afterEach(() => vi.useRealTimers());

async function conCarta() {
  const f = await setup();
  const ids = await f.t.run(async (ctx) => {
    const cat = await ctx.db.insert("categories", { nombre: "Cervezas", orden: 1, activa: true, version: 1 });
    const ipa = await ctx.db.insert("products", { categoryId: cat, nombre: "IPA", precio: 10000, etiquetas: [], sectores: [], controlaStock: false, activo: true, orden: 1, version: 1 });
    return { cat, ipa };
  });
  return { f, ...ids };
}

const insertar = (f: Fixture, ipa: Id<"products">, over: Record<string, unknown> = {}) =>
  f.t.run((ctx) =>
    ctx.db.insert("promos", {
      nombre: "Martes de IPA",
      tipo: "porcentaje",
      valor: 20,
      alcance: "producto",
      productIds: [ipa],
      vigenciaDesde: "2026-11-01",
      vigenciaHasta: "2026-11-30",
      dias: [2],
      horaDesde: "20:00",
      horaHasta: "23:00",
      usosUsados: 3,
      estado: "activa",
      creadoPor: f.users.dueno,
      creadoEn: 1,
      actualizadoPor: f.users.dueno,
      actualizadoEn: 1,
      ...over,
    } as never),
  );
const listar = async (f: Fixture) => (await f.t.query(vigentes, {})) as Array<Record<string, unknown>>;

describe("S12: promosPublicas:vigentes", () => {
  it("lista sin cuenta la promo de hoy con solo los campos públicos", async () => {
    const { f, ipa } = await conCarta();
    await insertar(f, ipa, { limiteUsos: 10 });
    reloj(ar("2026-11-17T12:00"));
    expect(await listar(f)).toEqual([
      { nombre: "Martes de IPA", tipo: "porcentaje", valor: 20, alcance: "producto", aplicaA: ["IPA"], horaDesde: "20:00", horaHasta: "23:00" },
    ]);
  });
  it("categoría y cuenta: nombres de la categoría o ninguno", async () => {
    const { f, ipa, cat } = await conCarta();
    await insertar(f, ipa, { alcance: "categoria", productIds: undefined, categoryIds: [cat], nombre: "Cervezas" });
    await insertar(f, ipa, { alcance: "cuenta", productIds: undefined, nombre: "Cuenta", creadoEn: 2, horaDesde: "21:00" });
    reloj(ar("2026-11-17T12:00"));
    const r = await listar(f);
    expect(r.map((p) => [p.alcance, p.aplicaA])).toEqual([["categoria", ["Cervezas"]], ["cuenta", []]]);
  });
  it("la libre activa aparece con su monto por persona y sus productos; una pausada o de otro día no", async () => {
    const { f, ipa } = await conCarta();
    await insertar(f, ipa, { nombre: "Cerveza libre", tipo: "libre", valor: 1500000 });
    await insertar(f, ipa, { nombre: "Pausada libre", tipo: "libre", valor: 900000, estado: "pausada" });
    await insertar(f, ipa, { nombre: "Libre del miércoles", tipo: "libre", valor: 800000, dias: [3] });
    reloj(ar("2026-11-17T12:00"));
    expect(await listar(f)).toEqual([
      { nombre: "Cerveza libre", tipo: "libre", valor: 1500000, alcance: "producto", aplicaA: ["IPA"], horaDesde: "20:00", horaHasta: "23:00" },
    ]);
  });
  it("día de la semana: otro día no aparece", async () => {
    const { f, ipa } = await conCarta();
    await insertar(f, ipa);
    reloj(ar("2026-11-18T12:00"));
    expect(await listar(f)).toEqual([]);
  });
  // The query reads the clock once per test, so each instant gets its own test.
  it.each([
    ["el primer día", "2026-11-17T09:00", { vigenciaDesde: "2026-11-17", vigenciaHasta: "2026-11-20" }, 1],
    ["el último día", "2026-11-17T09:00", { vigenciaDesde: "2026-11-10", vigenciaHasta: "2026-11-17" }, 1],
    ["antes de la vigencia", "2026-11-17T09:00", { vigenciaDesde: "2026-11-18", vigenciaHasta: "2026-11-30" }, 0],
    ["después de la vigencia", "2026-11-17T09:00", { vigenciaDesde: "2026-11-01", vigenciaHasta: "2026-11-16" }, 0],
  ])("vigencia: %s", async (_n, ahora, over, cantidad) => {
    const { f, ipa } = await conCarta();
    await insertar(f, ipa, over);
    reloj(ar(ahora));
    expect(await listar(f)).toHaveLength(cantidad);
  });
  it("borrador, pausada y vencida no aparecen", async () => {
    const { f, ipa } = await conCarta();
    for (const estado of ["borrador", "pausada", "vencida"]) await insertar(f, ipa, { estado });
    reloj(ar("2026-11-17T12:00"));
    expect(await listar(f)).toEqual([]);
  });
  it("tope de usos alcanzado no aparece; con usos disponibles sí", async () => {
    const { f, ipa } = await conCarta();
    await insertar(f, ipa, { limiteUsos: 3, usosUsados: 3, nombre: "Agotada" });
    await insertar(f, ipa, { limiteUsos: 4, usosUsados: 3, nombre: "Queda uno" });
    reloj(ar("2026-11-17T12:00"));
    expect((await listar(f)).map((p) => p.nombre)).toEqual(["Queda uno"]);
  });
  it("lista todas las de hoy, también con la franja ya terminada", async () => {
    const { f, ipa } = await conCarta();
    await insertar(f, ipa);
    reloj(ar("2026-11-17T23:30"));
    expect(await listar(f)).toHaveLength(1);
  });
  it.each([
    ["Buenos Aires: martes 22:30 aunque en UTC ya es miércoles", "America/Argentina/Buenos_Aires", "2026-11-18T01:30:00Z", 1],
    ["Buenos Aires: miércoles 00:30, la promo del martes ya no", "America/Argentina/Buenos_Aires", "2026-11-18T03:30:00Z", 0],
    ["Tokio: ya es miércoles a la misma hora", "Asia/Tokyo", "2026-11-18T01:30:00Z", 0],
    ["Tokio: martes 10:30", "Asia/Tokyo", "2026-11-17T01:30:00Z", 1],
  ])("zona horaria del bar cerca de medianoche: %s", async (_n, zonaHoraria, instante, cantidad) => {
    const { f, ipa } = await conCarta();
    await insertar(f, ipa);
    await f.t.run((ctx) => ctx.db.insert("configuracion", { zonaHoraria, moneda: "ARS", redondeoCentavos: 100, cierreDia: "04:00" }));
    reloj(Date.parse(instante));
    expect(await listar(f)).toHaveLength(cantidad);
  });
});

describe("S14: una promo borrada no aparece en Hoy", () => {
  it("activa y de hoy, pero borrada: no se lista; la otra sí", async () => {
    const { f, ipa } = await conCarta();
    await insertar(f, ipa, { nombre: "Borrada", eliminada: true, eliminadaEn: 5, eliminadaPor: f.users.dueno });
    await insertar(f, ipa, { nombre: "Viva", creadoEn: 2 });
    reloj(ar("2026-11-17T12:00"));
    expect((await listar(f)).map((p) => p.nombre)).toEqual(["Viva"]);
  });
  it("borrada con la mutación pública del panel deja de listarse", async () => {
    const { f, ipa } = await conCarta();
    const id = await insertar(f, ipa);
    reloj(ar("2026-11-17T12:00"));
    expect(await listar(f)).toHaveLength(1);
    await f.as("dueno").mutation(makeFunctionReference<"mutation">("promos:eliminar"), { promoId: id });
    expect(await listar(f)).toEqual([]);
  });
});
