// @vitest-environment edge-runtime
import { createHash } from "node:crypto";
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import { setup } from "./_test/access.fixture";
import { encolarAnulacion, encolarComanda } from "./_lib/impresion";

type Pendientes = { trabajos: { id: string; lineas: { t: string }[] }[] } | null;
const pendientes = makeFunctionReference<"mutation", { secreto: string; error?: string }, Pendientes>("impresion:pendientes");
const confirmar = makeFunctionReference<"mutation", { secreto: string; trabajoId: string }, string>("impresion:confirmar");

const SECRETO = "a".repeat(64);

async function preparar({ conImpresora = true } = {}) {
  const f = await setup();
  const ids = await f.t.run(async (ctx) => {
    const cocina = await ctx.db.insert("productionSectors", { nombre: "cocina" });
    const barra = await ctx.db.insert("productionSectors", { nombre: "barra" });
    const tableId = await ctx.db.insert("tables", { numero: 7, qrId: "7".repeat(32), activa: true });
    const sessionId = await ctx.db.insert("tableSessions", { tableId, estado: "abierta", comensales: 2, abiertaPor: f.users.dueno, abiertaEn: Date.now() });
    const orderId = await ctx.db.insert("orders", { canal: "mesa", estado: "pendiente", sessionId, creadoPor: f.users.dueno });
    const base = { orderId, variantes: [], precioUnitario: 100, estadoPreparacion: "pendiente" as const, anulado: false };
    const milanesa = await ctx.db.insert("orderItems", { ...base, nombre: "Milanesa", cantidad: 2, notas: "sin sal", sectores: [cocina] });
    const cerveza = await ctx.db.insert("orderItems", { ...base, nombre: "Cerveza", cantidad: 1, sectores: [barra] });
    if (conImpresora) {
      await ctx.db.insert("printDevices", {
        nombre: "Cocina", sectores: [cocina], secretoHash: createHash("sha256").update(SECRETO).digest("hex"), activo: true, creadoEn: Date.now(),
      });
    }
    await encolarComanda(ctx, orderId, [milanesa, cerveza]);
    return { sessionId, milanesa, cerveza };
  });
  const cola = async () => (await f.t.mutation(pendientes, { secreto: SECRETO }))!.trabajos;
  const anular = (id: typeof ids.milanesa) =>
    f.t.run(async (ctx) => {
      const item = (await ctx.db.get(id))!;
      await ctx.db.patch(id, { anulado: true, motivoAnulacion: "se equivocó" });
      await encolarAnulacion(ctx, item);
    });
  return { f, ...ids, cola, anular };
}

describe("impresora de cocina", () => {
  it("imprime solo los ítems de los sectores elegidos, con mesa y notas", async () => {
    const s = await preparar();
    const [trabajo, ...resto] = await s.cola();
    expect(resto).toEqual([]);
    const papel = trabajo.lineas.map((l) => l.t).join("\n");
    expect(papel).toContain("MESA 7");
    expect(papel).toContain("2 x Milanesa");
    expect(papel).toContain("sin sal");
    expect(papel).not.toContain("Cerveza");
  });

  it("sin impresora registrada no encola nada", async () => {
    const s = await preparar({ conImpresora: false });
    expect(await s.f.t.run((ctx) => ctx.db.query("printJobs").collect())).toEqual([]);
  });

  it("un ticket confirmado no vuelve a salir", async () => {
    const s = await preparar();
    const [{ id }] = await s.cola();
    expect(await s.f.t.mutation(confirmar, { secreto: SECRETO, trabajoId: id })).toBe("ok");
    expect(await s.cola()).toEqual([]);
  });

  it("rechaza un secreto incorrecto", async () => {
    const s = await preparar();
    const [{ id }] = await s.cola();
    expect(await s.f.t.mutation(pendientes, { secreto: "b".repeat(64) })).toBeNull();
    expect(await s.f.t.mutation(confirmar, { secreto: "b".repeat(64), trabajoId: id })).toBe("no_autorizado");
  });

  it("anular un ítem impreso saca un ticket ANULADO; uno que no se imprime, no", async () => {
    const s = await preparar();
    await s.anular(s.cerveza);
    expect(await s.cola()).toHaveLength(1);
    await s.anular(s.milanesa);
    const [comanda, anulacion] = await s.cola();
    expect(comanda.lineas.map((l) => l.t)).toContain("ANULADO: 2 x Milanesa");
    expect(anulacion.lineas.map((l) => l.t)).toEqual(expect.arrayContaining(["ANULADO", "2 x Milanesa", "  Motivo: se equivocó"]));
  });

  it("con la mesa cerrada no imprime la comanda pero sí la anulación", async () => {
    const s = await preparar();
    await s.anular(s.milanesa);
    await s.f.t.run((ctx) => ctx.db.patch(s.sessionId, { estado: "cerrada" }));
    const trabajos = await s.cola();
    expect(trabajos).toHaveLength(1);
    expect(trabajos[0].lineas[0].t).toBe("ANULADO");
  });
});
