// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import { setup } from "./_test/access.fixture";
import { cartaDePrueba, pedidos } from "./_test/orders.helper";

const listos = makeFunctionReference<"query">("cocina:listosParaEntregar");

describe("S6: listosParaEntregar", () => {
  it("lists ready mesa orders but never vianda orders", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const { id } = await f.as("mozo").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.agua, opciones: [], cantidad: 1 }] });
    await f.as("mozo").mutation(pedidos.atenderPedido, { orderId: id, estado: "aceptado" });
    await f.as("cocina").mutation(pedidos.prepararPedido, { orderId: id, estado: "en_preparacion" });
    await f.as("cocina").mutation(pedidos.prepararPedido, { orderId: id, estado: "listo" });
    const vianda = await f.t.run(async (ctx) => {
      const customerId = await ctx.db.insert("customers", { nombre: "Ana", consentimiento: { version: "x", fecha: 0 }, actualizadoEn: 0 });
      const menuId = await ctx.db.insert("viandaMenus", { fecha: "2026-11-19", cierre: "11:00", franjas: [{ desde: "12:00", hasta: "13:00" }] });
      const platoId = await ctx.db.insert("viandaPlatos", { menuId, nombre: "M", precio: 1, cupo: 1, reservados: 1, guarniciones: [], orden: 0 });
      return ctx.db.insert("orders", {
        canal: "vianda",
        estado: "listo",
        vianda: {
          token: "t",
          customerId,
          nombre: "Ana",
          telefono: "+541155551234",
          fecha: "2026-11-19",
          franja: { desde: "12:00", hasta: "13:00" },
          platoId,
          plato: "M",
          cantidad: 1,
          precioUnitario: 1,
          pago: "al_retirar",
        },
      });
    });
    const ids = (await f.as("mozo").query(listos, {})).map((o: { _id: string }) => o._id);
    expect(ids).toEqual([id]);
    expect(ids).not.toContain(vianda);
  });
});
