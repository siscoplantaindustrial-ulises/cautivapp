// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import type { Id } from "./_generated/dataModel";
import { MSG } from "./_test/access.fixture";
import { api as d, auditDe, clave, cuenta, enviar, flan, identidad, itemsDe, rechazado, salon } from "./_test/descuentos.helper";

/** Ítem comodín: a charge outside the carta on the table's bill (`comandas:agregarComodin`). */
type Args = Record<string, unknown>;
const agregarComodin = makeFunctionReference<"mutation", Args, { id: Id<"orders"> }>("comandas:agregarComodin");
const cola = makeFunctionReference<"query", Args, { pedidos: { items: { nombre: string }[] }[] }>("cocina:cola");
const cobrarManual = makeFunctionReference<"mutation", Args, unknown>("comandas:cobrar");

const ASADOR = 1500000;
const asador = (mesaId: Id<"tables">, extra: Args = {}): Args => ({ mesaId, clave: clave(), descripcion: "Préstamo del asador", monto: ASADOR, ...extra });

describe("ítem comodín", () => {
  it("se suma a la cuenta con su descripción e importe, y queda auditado", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    const { id } = await f.as("mozo").mutation(agregarComodin, asador(mesa3, { descripcion: "  Préstamo  del asador " }));
    const b = await cuenta(f, mesa3);
    expect(b.consumo).toBe(300000 + ASADOR);
    expect(b.saldo).toBe(300000 + ASADOR);
    expect(b.items[1]).toMatchObject({ nombre: "Préstamo del asador", cantidad: 1, subtotal: ASADOR });
    identidad(b);
    const [item] = await itemsDe(f, id);
    const auditoria = await auditDe(f, "orderItems.charge");
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]).toMatchObject({ despues: { nombre: "Préstamo del asador", precioUnitario: ASADOR, cantidad: 1 } });
    expect(item.productId).toBeUndefined();
  });

  it("no va a cocina ni avisa, y se cobra con el resto de la mesa", async () => {
    const { f, mesa3 } = await salon();
    const { id } = await f.as("mozo").mutation(agregarComodin, asador(mesa3));
    expect((await f.as("dueno").query(cola, {})).pedidos).toEqual([]);
    expect(await f.t.run((ctx) => ctx.db.query("notificationDeliveries").collect())).toEqual([]);
    expect((await f.t.run((ctx) => ctx.db.get(id)))?.estado).toBe("entregado");
    await f.as("mozo").mutation(cobrarManual, { mesaId: mesa3, medio: "efectivo" });
    expect((await cuenta(f, mesa3)).saldo).toBe(0);
  });

  it("admite descuento y se anula con motivo como cualquier ítem", async () => {
    const { f, mesa3 } = await salon();
    const { id } = await f.as("mozo").mutation(agregarComodin, asador(mesa3));
    const [item] = await itemsDe(f, id);
    await f.as("dueno").mutation(d.aplicar, { mesaId: mesa3, clave: clave(), alcance: "item", itemId: item._id, tipo: "porcentaje", valor: 10, motivo: "Amigos", autorizadoPor: f.users.dueno });
    expect((await cuenta(f, mesa3)).saldo).toBe(ASADOR * 0.9);
    await f.as("encargado").mutation(d.anularItem, { itemId: item._id, motivo: "Al final no lo usaron" });
    expect((await cuenta(f, mesa3)).saldo).toBe(0);
  });

  it("el reintento con la misma clave no lo duplica; con otros datos avisa", async () => {
    const { f, mesa3, mesa5 } = await salon();
    const args = asador(mesa3);
    const primero = await f.as("mozo").mutation(agregarComodin, args);
    expect(await f.as("mozo").mutation(agregarComodin, args)).toEqual(primero);
    expect((await cuenta(f, mesa3)).consumo).toBe(ASADOR);
    await rechazado(f, () => f.as("mozo").mutation(agregarComodin, { ...args, monto: 100 }), "CONFLICT", "Ese ítem ya se había agregado con otros datos. Revisá la cuenta antes de cargarlo de nuevo.");
    await rechazado(f, () => f.as("mozo").mutation(agregarComodin, { ...args, mesaId: mesa5 }), "CONFLICT", "Esa clave de envío ya se usó en otra mesa.");
  });

  it("rechaza datos inválidos, mesa sin abrir y a quien no carga pedidos, sin cambiar nada", async () => {
    const { f, mesa3, mesa5 } = await salon();
    for (const descripcion of ["", "   ", "x".repeat(61)]) {
      await rechazado(f, () => f.as("mozo").mutation(agregarComodin, asador(mesa3, { descripcion })), "INVALID_INPUT", "Indicá qué se cobra, en hasta 60 caracteres.");
    }
    for (const monto of [0, -100, 10.5, 10_000_000_001]) {
      await rechazado(f, () => f.as("mozo").mutation(agregarComodin, asador(mesa3, { monto })), "INVALID_INPUT", "El importe tiene que ser mayor que cero.");
    }
    await rechazado(f, () => f.as("mozo").mutation(agregarComodin, asador(mesa5)), "CONFLICT", "La mesa no está abierta.");
    await rechazado(f, () => f.as("cocina").mutation(agregarComodin, asador(mesa3)), "FORBIDDEN", MSG.noPermission);
  });
});
