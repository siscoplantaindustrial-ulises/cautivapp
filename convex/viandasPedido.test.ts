// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { PRIVACY_POLICY_VERSION } from "./_lib/privacy";
import { MENSAJES_VIANDAS } from "./_lib/viandas";
import { type Fixture, expectRejectedUnchanged, setup } from "./_test/access.fixture";

const menu = {
  guardarConfiguracion: makeFunctionReference<"mutation">("viandasMenu:guardarConfiguracion"),
  agregarPlato: makeFunctionReference<"mutation">("viandasMenu:agregarPlato"),
  editarPlato: makeFunctionReference<"mutation">("viandasMenu:editarPlato"),
};
const viandas = {
  menus: makeFunctionReference<"query">("viandas:menus"),
  pedir: makeFunctionReference<"mutation">("viandas:pedir"),
  cancelar: makeFunctionReference<"mutation">("viandas:cancelar"),
  misPedidos: makeFunctionReference<"query">("viandas:misPedidos"),
};
const ensureUser = makeFunctionReference<"mutation">("users:ensureUser");
const register = makeFunctionReference<"mutation">("customers:register");

/** Wall-clock time in Buenos Aires (UTC-3). 2026-11-19 is a Thursday. */
const ar = (fechaHora: string) => Date.parse(`${fechaHora}:00-03:00`);
const HOY = "2026-11-19";
const MANANA = "2026-11-20";
const PASADO = "2026-11-21";
const retiro = { desde: "12:00", hasta: "14:00" };
const milanesa = { nombre: "Milanesa", precio: 850000, cupo: 8, guarniciones: ["Puré", "Ensalada"] };
const tarta = { nombre: "Tarta de verdura", precio: 700000, cupo: 5, guarniciones: [] };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(ar(`${HOY}T09:00`));
});
afterEach(() => vi.useRealTimers());

async function dia(f: Fixture, fecha: string, platos = [milanesa]) {
  const ids: Id<"viandaPlatos">[] = [];
  for (const p of platos) ids.push(await f.as("dueno").mutation(menu.agregarPlato, { fecha, ...p }));
  return ids;
}

/** A signed-in, registered customer. */
async function cliente(f: Fixture, key = "ana", telefono: string | null = "+54 11 5555-1234") {
  const c = f.asIdentity(key, { email: `${key}@cliente.com`, emailVerified: true, name: key });
  await c.mutation(ensureUser, {});
  await c.mutation(register, { nombre: "Ana Pérez", politicaVersion: PRIVACY_POLICY_VERSION, ...(telefono ? { telefono } : {}) });
  return c;
}

const plato = (f: Fixture, id: Id<"viandaPlatos">) => f.t.run((ctx) => ctx.db.get(id));
const pedidos = (f: Fixture) => f.t.run((ctx) => ctx.db.query("orders").collect());
const pedido = (platoId: Id<"viandaPlatos">, extra: Record<string, unknown> = {}) => ({
  platoId,
  guarnicion: "Puré",
  cantidad: 1,
  ...extra,
});

describe("S3 S6: menus a customer can see", () => {
  it("menus (public) lists today and tomorrow with platos, guarniciones and viandas left", async () => {
    const f = await setup();
    const [mila] = await dia(f, HOY, [milanesa, tarta]);
    await dia(f, MANANA);
    await dia(f, PASADO);
    await f.t.run((ctx) => ctx.db.patch(mila, { reservados: 3 }));
    const menus = await f.t.query(viandas.menus, {});
    expect(menus.map((m: { fecha: string }) => m.fecha)).toEqual([HOY, MANANA]);
    expect(menus[0]).toMatchObject({ fecha: HOY, etiqueta: "jueves 19/11", abierto: true, cierre: "11:00", retiro });
    expect(menus[0].platos).toEqual([
      { _id: mila, nombre: "Milanesa", precio: 850000, guarniciones: ["Puré", "Ensalada"], disponibles: 5 },
      expect.objectContaining({ nombre: "Tarta de verdura", guarniciones: [], disponibles: 5 }),
    ]);
  });

  it("after the cierre the day shows closed; a day without platos is not listed", async () => {
    const f = await setup();
    await dia(f, HOY);
    vi.setSystemTime(ar(`${HOY}T11:00`));
    const menus = await f.t.query(viandas.menus, {});
    expect(menus).toHaveLength(1);
    expect(menus[0]).toMatchObject({ fecha: HOY, abierto: false });
  });
});

describe("S3 S8 S12: pedir", () => {
  it("creates an accepted vianda order with its own snapshot and takes the cupo", async () => {
    const f = await setup();
    const [mila] = await dia(f, HOY);
    const ana = await cliente(f);
    const { token } = await ana.mutation(viandas.pedir, pedido(mila, { cantidad: 2 }));
    expect(token).toMatch(/^[0-9a-f]{32}$/);
    const [order] = await pedidos(f);
    expect(order).toMatchObject({
      canal: "vianda",
      estado: "aceptado",
      vianda: {
        token,
        nombre: "Ana Pérez",
        telefono: "+541155551234",
        fecha: HOY,
        franja: retiro,
        platoId: mila,
        plato: "Milanesa",
        guarnicion: "Puré",
        cantidad: 2,
        precioUnitario: 850000,
        pago: "al_retirar",
      },
    });
    expect(await f.t.run((ctx) => ctx.db.query("orderItems").collect())).toEqual([]);
    expect((await plato(f, mila))?.reservados).toBe(2);
    expect(await ana.query(viandas.misPedidos, {})).toEqual([
      {
        token,
        fecha: HOY,
        franja: retiro,
        plato: "Milanesa",
        guarnicion: "Puré",
        cantidad: 2,
        total: 1700000,
        estado: "aceptado",
        cancelable: true,
        pago: "al_retirar",
        pagoOnline: null,
      },
    ]);
  });

  it("a plato without guarniciones is ordered without one", async () => {
    const f = await setup();
    const [t] = await dia(f, HOY, [tarta]);
    const ana = await cliente(f);
    await ana.mutation(viandas.pedir, { platoId: t, cantidad: 1 });
    const [order] = await pedidos(f);
    expect(order.vianda).not.toHaveProperty("guarnicion");
  });

  it("R1: ordering needs an account (anonymous and signed-in non-customers are rejected)", async () => {
    const f = await setup();
    const [mila] = await dia(f, HOY);
    await expectRejectedUnchanged(f, () => f.t.mutation(viandas.pedir, pedido(mila)), "UNAUTHENTICATED");
    const sinPerfil = f.asIdentity("beto", { email: "beto@cliente.com", emailVerified: true });
    await sinPerfil.mutation(ensureUser, {});
    await expectRejectedUnchanged(f, () => sinPerfil.mutation(viandas.pedir, pedido(mila)), "NOT_FOUND");
  });

  it("S14: an order at 11:01 with cierre 11:00 is rejected, naming the next available day", async () => {
    const f = await setup();
    const [mila] = await dia(f, HOY);
    await dia(f, MANANA);
    const ana = await cliente(f);
    vi.setSystemTime(ar(`${HOY}T11:01`));
    await expectRejectedUnchanged(
      f,
      () => ana.mutation(viandas.pedir, pedido(mila)),
      "CONFLICT",
      `${MENSAJES_VIANDAS.cerrado} Próximo día disponible: viernes 20/11.`,
    );
  });

  it("S13: without another open day the message says so", async () => {
    const f = await setup();
    const [mila] = await dia(f, HOY);
    const ana = await cliente(f);
    vi.setSystemTime(ar(`${HOY}T11:00`));
    await expectRejectedUnchanged(
      f,
      () => ana.mutation(viandas.pedir, pedido(mila)),
      "CONFLICT",
      `${MENSAJES_VIANDAS.cerrado} Por ahora no hay otro día disponible.`,
    );
  });

  it("S14: a guarnición of another day (or none when the plato has them) is rejected", async () => {
    const f = await setup();
    const [mila] = await dia(f, HOY);
    await dia(f, MANANA, [{ ...milanesa, guarniciones: ["Papas fritas"] }]);
    const ana = await cliente(f);
    await expectRejectedUnchanged(f, () => ana.mutation(viandas.pedir, pedido(mila, { guarnicion: "Papas fritas" })), "INVALID_INPUT", MENSAJES_VIANDAS.guarnicionAjena);
    await expectRejectedUnchanged(f, () => ana.mutation(viandas.pedir, pedido(mila, { guarnicion: undefined })), "INVALID_INPUT", MENSAJES_VIANDAS.guarnicionAjena);
  });

  it("a guarnición for a plato without guarniciones is rejected", async () => {
    const f = await setup();
    const [t] = await dia(f, HOY, [tarta]);
    const ana = await cliente(f);
    await expectRejectedUnchanged(f, () => ana.mutation(viandas.pedir, pedido(t)), "INVALID_INPUT", MENSAJES_VIANDAS.guarnicionAjena);
  });

  it("there is no franja to choose: the configured one is stored with the order", async () => {
    const f = await setup();
    const [mila] = await dia(f, HOY);
    const ana = await cliente(f);
    await ana.mutation(viandas.pedir, pedido(mila));
    expect((await pedidos(f))[0].vianda?.franja).toEqual(retiro);
  });

  it("S11: cantidad 1–10", async () => {
    const f = await setup();
    const [mila] = await dia(f, HOY, [{ ...milanesa, cupo: 20 }]);
    const ana = await cliente(f);
    for (const cantidad of [0, 11, 1.5]) {
      await expectRejectedUnchanged(f, () => ana.mutation(viandas.pedir, pedido(mila, { cantidad })), "INVALID_INPUT", MENSAJES_VIANDAS.cantidadInvalida);
    }
    await ana.mutation(viandas.pedir, pedido(mila, { cantidad: 10 }));
    expect((await plato(f, mila))?.reservados).toBe(10);
  });

  it("L2: only today and tomorrow can be ordered", async () => {
    const f = await setup();
    const [mila] = await dia(f, PASADO);
    const ana = await cliente(f);
    await expectRejectedUnchanged(f, () => ana.mutation(viandas.pedir, pedido(mila)), "CONFLICT", MENSAJES_VIANDAS.fueraDeVentana);
  });

  it("S8 S14: 10 simultaneous orders with cupo 8 → 8 accepted", async () => {
    const f = await setup();
    const [mila] = await dia(f, HOY);
    await dia(f, MANANA);
    const ana = await cliente(f);
    const resultados = await Promise.allSettled(Array.from({ length: 10 }, () => ana.mutation(viandas.pedir, pedido(mila))));
    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(8);
    for (const r of resultados.filter((r) => r.status === "rejected")) {
      expect((r as PromiseRejectedResult).reason.data).toEqual({
        code: "CONFLICT",
        message: `${MENSAJES_VIANDAS.sinCupo("Milanesa")} Próximo día disponible: viernes 20/11.`,
      });
    }
    expect((await plato(f, mila))?.reservados).toBe(8);
    expect(await pedidos(f)).toHaveLength(8);
  });

  it("asking for more than what is left says how many remain", async () => {
    const f = await setup();
    const [mila] = await dia(f, HOY);
    const ana = await cliente(f);
    await ana.mutation(viandas.pedir, pedido(mila, { cantidad: 7 }));
    await expectRejectedUnchanged(f, () => ana.mutation(viandas.pedir, pedido(mila, { cantidad: 2 })), "CONFLICT", MENSAJES_VIANDAS.pocoCupo(1));
  });

  it("the phone comes from the profile or the order; one of them is required and must be valid", async () => {
    const f = await setup();
    const [mila] = await dia(f, HOY);
    const ana = await cliente(f, "ana", null);
    await expectRejectedUnchanged(f, () => ana.mutation(viandas.pedir, pedido(mila)), "INVALID_INPUT", MENSAJES_VIANDAS.sinTelefono);
    await expectRejectedUnchanged(f, () => ana.mutation(viandas.pedir, pedido(mila, { telefono: "123" })), "INVALID_INPUT", MENSAJES_VIANDAS.telefonoInvalido);
    await ana.mutation(viandas.pedir, pedido(mila, { telefono: "011 15 5555-9999" }));
    expect((await pedidos(f))[0].vianda?.telefono).toBe("+541155559999");
  });
});

describe("S7 S12: cancelar", () => {
  it("R5: cancelling before the cierre frees the cupo", async () => {
    const f = await setup();
    const [mila] = await dia(f, HOY);
    const ana = await cliente(f);
    const { token } = await ana.mutation(viandas.pedir, pedido(mila, { cantidad: 3 }));
    await ana.mutation(viandas.cancelar, { token });
    expect((await plato(f, mila))?.reservados).toBe(0);
    const [order] = await pedidos(f);
    expect(order).toMatchObject({ estado: "cancelado", motivoCancelacion: MENSAJES_VIANDAS.motivoCliente });
    expect(await ana.query(viandas.misPedidos, {})).toEqual([expect.objectContaining({ token, estado: "cancelado", cancelable: false })]);
  });

  it("R2: after the cierre an order cannot be cancelled", async () => {
    const f = await setup();
    const [mila] = await dia(f, HOY);
    const ana = await cliente(f);
    const { token } = await ana.mutation(viandas.pedir, pedido(mila));
    vi.setSystemTime(ar(`${HOY}T11:00`));
    expect(await ana.query(viandas.misPedidos, {})).toEqual([expect.objectContaining({ cancelable: false })]);
    await expectRejectedUnchanged(f, () => ana.mutation(viandas.cancelar, { token }), "CONFLICT", MENSAJES_VIANDAS.cancelarCerrado);
  });

  it("another customer's order is not found; a cancelled or ready order cannot be cancelled", async () => {
    const f = await setup();
    const [mila] = await dia(f, HOY);
    const ana = await cliente(f);
    const beto = await cliente(f, "beto");
    const { token } = await ana.mutation(viandas.pedir, pedido(mila));
    await expectRejectedUnchanged(f, () => beto.mutation(viandas.cancelar, { token }), "NOT_FOUND");
    await expectRejectedUnchanged(f, () => ana.mutation(viandas.cancelar, { token: "f".repeat(32) }), "NOT_FOUND");
    await ana.mutation(viandas.cancelar, { token });
    await expectRejectedUnchanged(f, () => ana.mutation(viandas.cancelar, { token }), "INVALID_TRANSITION");
    const otro = await ana.mutation(viandas.pedir, pedido(mila));
    await f.t.run(async (ctx) => {
      const o = (await ctx.db.query("orders").collect()).find((x) => x.vianda?.token === otro.token)!;
      await ctx.db.patch(o._id, { estado: "listo" });
    });
    await expectRejectedUnchanged(f, () => ana.mutation(viandas.cancelar, { token: otro.token }), "INVALID_TRANSITION");
  });

  it("misPedidos lists only the caller's orders and needs an account", async () => {
    const f = await setup();
    const [mila] = await dia(f, HOY);
    const ana = await cliente(f);
    const beto = await cliente(f, "beto");
    await ana.mutation(viandas.pedir, pedido(mila));
    expect(await beto.query(viandas.misPedidos, {})).toEqual([]);
    await expectRejectedUnchanged(f, () => f.t.query(viandas.misPedidos, {}), "UNAUTHENTICATED");
  });
});

describe("L20 L21: configured cierre and franja", () => {
  const nueva = { cierre: "10:00", retiro: { desde: "13:00", hasta: "14:30" } };

  it("menus show the configured cierre and franja", async () => {
    const f = await setup();
    await dia(f, HOY);
    await f.as("dueno").mutation(menu.guardarConfiguracion, nueva);
    expect((await f.t.query(viandas.menus, {}))[0]).toMatchObject({ abierto: true, cierre: "10:00", retiro: nueva.retiro });
  });

  it("a changed cierre applies to ordering: 10:30 is closed with cierre 10:00", async () => {
    const f = await setup();
    const [mila] = await dia(f, HOY);
    const ana = await cliente(f);
    vi.setSystemTime(ar(`${HOY}T10:30`));
    await f.as("dueno").mutation(menu.guardarConfiguracion, nueva);
    await expectRejectedUnchanged(
      f,
      () => ana.mutation(viandas.pedir, pedido(mila)),
      "CONFLICT",
      `${MENSAJES_VIANDAS.cerrado} Por ahora no hay otro día disponible.`,
    );
  });

  it("a changed cierre applies to cancelling", async () => {
    const f = await setup();
    const [mila] = await dia(f, HOY);
    const ana = await cliente(f);
    const { token } = await ana.mutation(viandas.pedir, pedido(mila));
    vi.setSystemTime(ar(`${HOY}T10:30`));
    expect(await ana.query(viandas.misPedidos, {})).toEqual([expect.objectContaining({ cancelable: true })]);
    await f.as("dueno").mutation(menu.guardarConfiguracion, nueva);
    expect(await ana.query(viandas.misPedidos, {})).toEqual([expect.objectContaining({ cancelable: false })]);
    await expectRejectedUnchanged(f, () => ana.mutation(viandas.cancelar, { token }), "CONFLICT", MENSAJES_VIANDAS.cancelarCerrado);
  });

  it("an order keeps the franja it was made with after the configuration changes", async () => {
    const f = await setup();
    const [mila] = await dia(f, HOY);
    const ana = await cliente(f);
    await ana.mutation(viandas.pedir, pedido(mila));
    await f.as("dueno").mutation(menu.guardarConfiguracion, nueva);
    expect((await pedidos(f))[0].vianda?.franja).toEqual(retiro);
    expect((await ana.query(viandas.misPedidos, {}))[0].franja).toEqual(retiro);
  });
});

describe("S10 R7: editing the price keeps existing orders", () => {
  it("an order keeps its price after the plato's price changes", async () => {
    const f = await setup();
    const [mila] = await dia(f, HOY);
    const ana = await cliente(f);
    await ana.mutation(viandas.pedir, pedido(mila, { cantidad: 2 }));
    await f.as("dueno").mutation(menu.editarPlato, { platoId: mila, ...milanesa, precio: 990000 });
    expect((await pedidos(f))[0].vianda?.precioUnitario).toBe(850000);
    expect((await ana.query(viandas.misPedidos, {}))[0].total).toBe(1700000);
  });
});
