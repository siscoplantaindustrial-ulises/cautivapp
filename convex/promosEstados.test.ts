// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { MENSAJES_PROMO, type EstadoPromo } from "./_lib/promos";
import { expectError, expectRejectedUnchanged, setup, type Fixture } from "./_test/access.fixture";

const promos = {
  crear: makeFunctionReference<"mutation">("promos:crear"),
  actualizar: makeFunctionReference<"mutation">("promos:actualizar"),
  cambiarEstado: makeFunctionReference<"mutation">("promos:cambiarEstado"),
  vencer: makeFunctionReference<"mutation">("promos:vencer"),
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
  const ipa = await f.t.run(async (ctx) => {
    const cat = await ctx.db.insert("categories", { nombre: "Cervezas", orden: 1, activa: true, version: 1 });
    return ctx.db.insert("products", { categoryId: cat, nombre: "IPA", precio: 10000, etiquetas: [], sectores: [], controlaStock: false, activo: true, orden: 1, version: 1 });
  });
  return { f, ipa };
}
type Carta = Awaited<ReturnType<typeof conCarta>>;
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
const crear = async (c: Carta, over: Record<string, unknown> = {}) =>
  (await c.f.as("dueno").mutation(promos.crear, entrada(c, over))) as { id: Id<"promos"> };
const cambiar = (c: Carta, id: Id<"promos">, estado: EstadoPromo) => c.f.as("dueno").mutation(promos.cambiarEstado, { promoId: id, estado });

const ESTADOS: EstadoPromo[] = ["borrador", "activa", "pausada", "vencida"];
const PERMITIDAS: [EstadoPromo, EstadoPromo][] = [
  ["borrador", "activa"],
  ["activa", "pausada"],
  ["pausada", "activa"],
  ["activa", "vencida"],
];
const ACCION: Record<string, string> = {
  "borrador>activa": "promos.activate",
  "activa>pausada": "promos.pause",
  "pausada>activa": "promos.resume",
  "activa>vencida": "promos.expire",
};
const auditoria = (f: Fixture) => f.t.run((ctx) => ctx.db.query("auditLog").collect());

describe("S11: transiciones de estado", () => {
  for (const [de, a] of PERMITIDAS) {
    it(`${de} → ${a} se permite`, async () => {
      const c = await conCarta();
      const { id } = await crear(c);
      await c.f.t.run((ctx) => ctx.db.patch(id, { estado: de }));
      vi.setSystemTime(AHORA + 1000);
      expect(await cambiar(c, id, a)).toMatchObject({ id, estado: a });
      expect((await filas(c.f))[0]).toMatchObject({ estado: a, actualizadoPor: c.f.users.dueno, actualizadoEn: AHORA + 1000 });
      const log = await auditoria(c.f);
      expect(log.map((x) => x.accion)).toEqual(["promos.create", ACCION[`${de}>${a}`]]);
      expect(log[1]).toMatchObject({ entidad: "promos", entidadId: id, userId: c.f.users.dueno });
      expect(log[1].antes).toMatchObject({ estado: de });
      expect(log[1].despues).toMatchObject({ estado: a });
    });
  }
  for (const de of ESTADOS)
    for (const a of ESTADOS) {
      if (PERMITIDAS.some(([x, y]) => x === de && y === a)) continue;
      it(`${de} → ${a} se rechaza y no cambia nada`, async () => {
        const c = await conCarta();
        const { id } = await crear(c);
        await c.f.t.run((ctx) => ctx.db.patch(id, { estado: de }));
        await rechazada(c.f, () => cambiar(c, id, a), "INVALID_TRANSITION", MENSAJES_PROMO.transicion);
        expect((await auditoria(c.f)).map((x) => x.accion)).toEqual(["promos.create"]);
      });
    }
  it("una promo inexistente es NOT_FOUND", async () => {
    const c = await conCarta();
    const { id } = await crear(c);
    await c.f.t.run((ctx) => ctx.db.delete(id));
    await rechazada(c.f, () => cambiar(c, id, "activa"), "NOT_FOUND");
    expect((await auditoria(c.f)).map((x) => x.accion)).toEqual(["promos.create"]);
  });
  it("sin promos.manage no cambia el estado ni escribe auditoría", async () => {
    const c = await conCarta();
    const { id } = await crear(c);
    await expect(c.f.as("encargado").mutation(promos.cambiarEstado, { promoId: id, estado: "activa" })).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
    expect((await auditoria(c.f)).map((x) => x.accion)).toEqual(["promos.create"]);
  });
  it("reanudar una promo cuya vigencia ya terminó se rechaza (y un legacy borrador también)", async () => {
    const c = await conCarta();
    const { id } = await crear(c);
    await c.f.t.run((ctx) => ctx.db.patch(id, { estado: "pausada", vigenciaDesde: "2026-10-01", vigenciaHasta: "2026-11-16" }));
    await rechazada(c.f, () => cambiar(c, id, "activa"), "CONFLICT", MENSAJES_PROMO.vigenciaTerminada);
    await c.f.t.run((ctx) => ctx.db.patch(id, { estado: "borrador" }));
    await rechazada(c.f, () => cambiar(c, id, "activa"), "CONFLICT", MENSAJES_PROMO.vigenciaTerminada);
  });
  it("L10: crear una promo cuya vigencia ya terminó se rechaza y no guarda nada", async () => {
    const c = await conCarta();
    await rechazada(c.f, () => c.f.as("dueno").mutation(promos.crear, entrada(c, { vigenciaDesde: "2026-10-01", vigenciaHasta: "2026-11-16" })), "CONFLICT", MENSAJES_PROMO.vigenciaTerminada);
    expect(await auditoria(c.f)).toEqual([]);
  });
  it("el último día de la vigencia todavía se puede crear (y queda activa)", async () => {
    const c = await conCarta();
    const { id } = await crear(c, { vigenciaDesde: "2026-11-01", vigenciaHasta: "2026-11-17" });
    expect((await filas(c.f))[0]).toMatchObject({ _id: id, estado: "activa" });
    vi.setSystemTime(ar("2026-11-17T23:59"));
    const otra = await crear(c, { nombre: "Otra", vigenciaDesde: "2026-11-01", vigenciaHasta: "2026-11-17" });
    expect((await filas(c.f)).find((x) => x._id === otra.id)).toMatchObject({ estado: "activa" });
  });
});

describe("S11: vencida automática al terminar la vigencia (en la hora del bar)", () => {
  const activa = async (over: Record<string, unknown> = {}) => {
    const c = await conCarta();
    const { id } = await crear(c, { vigenciaDesde: "2026-11-01", vigenciaHasta: "2026-11-17", ...over });
    // L10: saving already activates; nothing to switch on.
    return { c, id };
  };
  const correr = (c: Carta, id: Id<"promos">) => c.f.t.mutation(promos.vencer, { recordId: id });
  const estado = async (c: Carta) => (await filas(c.f))[0].estado;
  const programadas = (c: Carta) => c.f.t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());

  it("al activar queda programado el vencimiento a la medianoche del bar tras el último día", async () => {
    const { c } = await activa();
    const todas = await programadas(c);
    expect(todas).toHaveLength(1);
    // 2026-11-18T00:00 in the bar (UTC-3) = 03:00 UTC of the 18th.
    expect(todas[0].scheduledTime).toBe(Date.parse("2026-11-18T03:00:00Z"));
  });
  it("antes del fin del último día sigue activa; pasada la medianoche del bar pasa a vencida", async () => {
    const { c, id } = await activa();
    vi.setSystemTime(ar("2026-11-17T23:59"));
    await correr(c, id);
    expect(await estado(c)).toBe("activa");
    vi.setSystemTime(ar("2026-11-18T00:00"));
    await correr(c, id);
    expect((await filas(c.f))[0]).toMatchObject({ estado: "vencida", actualizadoEn: ar("2026-11-18T00:00") });
    // The system expires it: one audit row, no actor; running again writes nothing more.
    await correr(c, id);
    const log = (await auditoria(c.f)).filter((x) => x.accion === "promos.expire");
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ entidad: "promos", entidadId: id });
    expect(log[0].userId).toBeUndefined();
    expect(log[0].antes).toMatchObject({ estado: "activa" });
    expect(log[0].despues).toMatchObject({ estado: "vencida" });
  });
  it("es idempotente y deja en paz a las pausadas y borradores", async () => {
    const { c, id } = await activa();
    vi.setSystemTime(ar("2026-11-19T10:00"));
    await correr(c, id);
    await correr(c, id);
    expect(await estado(c)).toBe("vencida");
    await c.f.t.run((ctx) => ctx.db.patch(id, { estado: "pausada" }));
    await correr(c, id);
    expect(await estado(c)).toBe("pausada");
    await c.f.t.run((ctx) => ctx.db.patch(id, { estado: "borrador" }));
    await correr(c, id);
    expect(await estado(c)).toBe("borrador");
  });
  it("si se extendió la vigencia después, espera al nuevo fin", async () => {
    const { c, id } = await activa();
    await c.f.as("dueno").mutation(promos.actualizar, { promoId: id, ...entrada(c, { vigenciaHasta: "2026-11-30" }) });
    vi.setSystemTime(ar("2026-11-19T10:00"));
    await correr(c, id);
    expect(await estado(c)).toBe("activa");
    expect((await programadas(c)).some((p) => p.scheduledTime === Date.parse("2026-12-01T03:00:00Z"))).toBe(true);
  });
  it("reanudar una pausada programa un nuevo vencer a la medianoche del bar tras el último día", async () => {
    const { c, id } = await activa();
    await cambiar(c, id, "pausada");
    const antes = (await programadas(c)).length;
    await cambiar(c, id, "activa");
    const todas = await programadas(c);
    expect(todas).toHaveLength(antes + 1);
    expect(todas.filter((p) => p.scheduledTime === Date.parse("2026-11-18T03:00:00Z")).length).toBeGreaterThanOrEqual(2);
  });
  it("acortar la vigencia de una activa: tras el nuevo fin, vencer la pasa a vencida", async () => {
    const { c, id } = await activa({ vigenciaHasta: "2026-11-30" });
    await c.f.as("dueno").mutation(promos.actualizar, { promoId: id, ...entrada(c, { vigenciaHasta: "2026-11-18" }) });
    expect((await programadas(c)).some((p) => p.scheduledTime === Date.parse("2026-11-19T03:00:00Z"))).toBe(true);
    vi.setSystemTime(ar("2026-11-18T23:59"));
    await correr(c, id);
    expect(await estado(c)).toBe("activa");
    vi.setSystemTime(ar("2026-11-19T00:00"));
    await correr(c, id);
    expect(await estado(c)).toBe("vencida");
  });
  it("actualizar una activa con vigenciaHasta anterior a hoy: vencer la vence enseguida", async () => {
    const { c, id } = await activa({ vigenciaHasta: "2026-11-30" });
    await c.f.as("dueno").mutation(promos.actualizar, { promoId: id, ...entrada(c, { vigenciaDesde: "2026-11-01", vigenciaHasta: "2026-11-10" }) });
    expect(await estado(c)).toBe("activa");
    await correr(c, id);
    expect(await estado(c)).toBe("vencida");
  });
  it("una promo vencida no se reactiva", async () => {
    const { c, id } = await activa();
    vi.setSystemTime(ar("2026-11-18T00:30"));
    await correr(c, id);
    await expectError(cambiar(c, id, "activa"), "INVALID_TRANSITION", MENSAJES_PROMO.transicion);
  });
});
