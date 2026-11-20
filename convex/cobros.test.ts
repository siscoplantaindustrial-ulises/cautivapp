// @vitest-environment edge-runtime
import { describe, expect, it } from "vitest";
import type { Doc } from "./_generated/dataModel";
import { cobrosDelPedido, itemCobrado, pedidoCobrado } from "./_lib/cobros";
import { setup } from "./_test/access.fixture";
import { cartaDePrueba, itemsOf, pedidos } from "./_test/orders.helper";

/** pagos S6: `cobros.ts` reads the real payments and refunds. */
describe("cobros: derived from payments", () => {
  async function pedidoDeMesa() {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const { id } = await f.as("dueno").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.agua, opciones: [], cantidad: 1 }] });
    const [item] = await itemsOf(f, id);
    const pago = (estado: Doc<"payments">["estado"], monto: number, clave: string) =>
      f.t.run((ctx) =>
        ctx.db.insert("payments", { orderId: id, monto, moneda: "ARS", medio: "efectivo", estado, idempotencyKey: clave, creadoEn: 1, actualizadoEn: 1 }),
      );
    const leer = () =>
      f.t.run(async (ctx) => {
        const order = (await ctx.db.get(id))!;
        return { cobros: await cobrosDelPedido(ctx, id), item: await itemCobrado(ctx, item!._id), cobrado: await pedidoCobrado(ctx, order) };
      });
    return { f, id, pago, leer };
  }

  it("nothing is collected without payments, or with payments that are not settled", async () => {
    const { pago, leer } = await pedidoDeMesa();
    expect(await leer()).toEqual({ cobros: { cobrado: 0, devuelto: 0 }, item: false, cobrado: false });
    for (const [i, estado] of (["created", "pending", "processing", "rejected", "expired", "cancelled"] as const).entries()) await pago(estado, 500, `k${i}`);
    expect(await leer()).toEqual({ cobros: { cobrado: 0, devuelto: 0 }, item: false, cobrado: false });
  });

  it("sums approved, partially refunded and refunded payments and the refunds that were not rejected", async () => {
    const { f, pago, leer } = await pedidoDeMesa();
    const a = await pago("approved", 1000, "a");
    const b = await pago("partially_refunded", 2000, "b");
    const reembolso = (paymentId: typeof a, monto: number, estado: "pending" | "approved" | "rejected", clave: string) =>
      f.t.run((ctx) =>
        ctx.db.insert("refunds", { paymentId, monto, motivo: "x", estado, idempotencyKey: clave, registradoPor: f.users.dueno, creadoEn: 1, actualizadoEn: 1 }),
      );
    await reembolso(b, 300, "approved", "r1");
    await reembolso(b, 200, "pending", "r2");
    await reembolso(a, 999, "rejected", "r3");
    expect(await leer()).toEqual({ cobros: { cobrado: 3000, devuelto: 500 }, item: true, cobrado: true });
  });

  it("a legacy order with only cobradoEn reads cobrado (no amount on record)", async () => {
    const { f, id } = await pedidoDeMesa();
    const [item] = await itemsOf(f, id);
    const viejo = await f.t.run(async (ctx) => {
      const oid = await ctx.db.insert("orders", {
        canal: "takeaway",
        estado: "entregado",
        takeAway: { nombre: "A", telefono: "1", loAntesPosible: true, retiroEn: 1, pago: "al_retirar", token: "t", cobradoEn: 5 } as never,
      });
      return { oid, cobrado: await pedidoCobrado(ctx, (await ctx.db.get(oid))!), cobros: await cobrosDelPedido(ctx, oid) };
    });
    expect(viejo.cobrado).toBe(true);
    expect(viejo.cobros).toEqual({ cobrado: 0, devuelto: 0 });
    expect(item).toBeDefined();
  });
});
