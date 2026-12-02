// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import { MSG, expectRejectedUnchanged, setup, type Fixture } from "./_test/access.fixture";
import { cartaDePrueba, getOrder, itemsOf, pedidos, type Carta } from "./_test/orders.helper";
import type { Id } from "./_generated/dataModel";

/** cocina-y-barra T2: S14 (orders.prepare filtered by assigned sectors) and S11 (kitchen only prepares). */

const setSectors = makeFunctionReference<"mutation">("staff:setSectors");
const list = makeFunctionReference<"query">("staff:list");
const staffSectores = makeFunctionReference<"query">("staff:sectores");
const OTRO_SECTOR = "Ese ítem es de otro sector.";

const asignar = (f: Fixture, membershipId: Id<"memberships">, sectores: Id<"productionSectors">[], who: "dueno" | "mozo" | "encargado" = "dueno") =>
  f.as(who).mutation(setSectors, { membershipId, sectores });

async function mixto(f: Fixture, c: Carta) {
  return (
    await f.as("mozo").mutation(pedidos.crear, {
      canal: "mesa",
      items: [
        { productId: c.milanesa, opciones: [c.jugosa], cantidad: 1 },
        { productId: c.flan, opciones: [], cantidad: 1 },
      ],
    })
  ).id;
}

const auditOf = (f: Fixture) => f.t.run((ctx) => ctx.db.query("auditLog").collect());

describe("S14: staff:setSectors", () => {
  it("assigns sectors (deduplicated), shows them in staff:list and audits the change", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await asignar(f, f.memberships.cocina, [c.sectores.barra, c.sectores.barra, c.sectores.cocina]);
    const row = await f.t.run((ctx) => ctx.db.get(f.memberships.cocina));
    expect(row?.sectores).toEqual([c.sectores.barra, c.sectores.cocina]);
    const rows = (await f.as("dueno").query(list, {})) as { membershipId: string; sectores: string[] }[];
    expect(rows.find((r) => r.membershipId === f.memberships.cocina)?.sectores).toEqual([c.sectores.barra, c.sectores.cocina]);
    expect(rows.find((r) => r.membershipId === f.memberships.mozo)?.sectores).toEqual([]);
    const audits = await auditOf(f);
    expect(audits.at(-1)).toMatchObject({
      userId: f.users.dueno,
      accion: "staff.setSectors",
      entidad: "memberships",
      entidadId: f.memberships.cocina,
      antes: { rolClave: "cocina", sectores: [] },
      despues: { rolClave: "cocina", sectores: [c.sectores.barra, c.sectores.cocina] },
    });
  });

  it("an empty list clears the assignment (all sectors again)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await asignar(f, f.memberships.cocina, [c.sectores.barra]);
    await asignar(f, f.memberships.cocina, []);
    expect((await f.t.run((ctx) => ctx.db.get(f.memberships.cocina)))?.sectores).toEqual([]);
  });

  it("rejects an unknown sector, a missing membership, no users.manage, own membership and a higher target; nothing changes", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const gone = await f.t.run(async (ctx) => {
      const id = await ctx.db.insert("productionSectors", { nombre: "temporal" });
      await ctx.db.delete(id);
      return id;
    });
    const goneMembership = await f.t.run(async (ctx) => {
      const id = await ctx.db.insert("memberships", { email: "x@example.com", roleId: f.roles.mozo, permisosExtra: [], estado: "invitada" });
      await ctx.db.delete(id);
      return id;
    });
    await expectRejectedUnchanged(f, () => asignar(f, f.memberships.cocina, [gone]), "NOT_FOUND");
    await expectRejectedUnchanged(f, () => asignar(f, goneMembership, [c.sectores.barra]), "NOT_FOUND");
    await expectRejectedUnchanged(f, () => asignar(f, f.memberships.cocina, [c.sectores.barra], "mozo"), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(f, () => asignar(f, f.memberships.dueno, [c.sectores.barra]), "FORBIDDEN", MSG.self);
    await expectRejectedUnchanged(
      f,
      () => f.as("gestor").mutation(setSectors, { membershipId: f.memberships.dueno, sectores: [c.sectores.barra] }),
      "FORBIDDEN",
      MSG.higher,
    );
  });
});

describe("S14: staff:sectores (choices for the assignment)", () => {
  it("lists every production sector to who manages staff, and only to them", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const sectores = (await f.as("gestor").query(staffSectores, {})) as { _id: string; nombre: string }[];
    expect(sectores.map((s) => [s._id, s.nombre]).sort()).toEqual(
      [
        [c.sectores.barra, "barra"],
        [c.sectores.cocina, "cocina"],
        [c.sectores.parrilla, "parrilla"],
      ].sort(),
    );
    await expectRejectedUnchanged(f, () => f.as("mozo").query(staffSectores, {}), "FORBIDDEN", MSG.noPermission);
  });
});

describe("S14: prepararItem filtered by assigned sectors", () => {
  it("a member assigned to cocina prepares cocina items but not barra items (FORBIDDEN, nothing changes)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await asignar(f, f.memberships.cocina, [c.sectores.cocina]);
    const id = await mixto(f, c);
    const [milanesa, flan] = await itemsOf(f, id);
    await f.as("cocina").mutation(pedidos.prepararItem, { itemId: milanesa._id, estado: "en_preparacion" });
    expect((await itemsOf(f, id))[0].estadoPreparacion).toBe("en_preparacion");
    await expectRejectedUnchanged(
      f,
      () => f.as("cocina").mutation(pedidos.prepararItem, { itemId: flan._id, estado: "en_preparacion" }),
      "FORBIDDEN",
      OTRO_SECTOR,
    );
  });

  it("an item in several sectors can be prepared from any of them", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await f.t.run((ctx) => ctx.db.patch(c.flan, { sectores: [c.sectores.cocina, c.sectores.barra] }));
    await asignar(f, f.memberships.cocina, [c.sectores.barra]);
    const id = await mixto(f, c);
    const [, flan] = await itemsOf(f, id);
    await f.as("cocina").mutation(pedidos.prepararItem, { itemId: flan._id, estado: "en_preparacion" });
    expect((await itemsOf(f, id))[1].estadoPreparacion).toBe("en_preparacion");
  });

  it("without an assignment every sector is allowed (encargado and cocina)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const [milanesa, flan] = await itemsOf(f, id);
    await f.as("cocina").mutation(pedidos.prepararItem, { itemId: milanesa._id, estado: "en_preparacion" });
    await f.as("encargado").mutation(pedidos.prepararItem, { itemId: flan._id, estado: "en_preparacion" });
    expect((await itemsOf(f, id)).map((i) => i.estadoPreparacion)).toEqual(["en_preparacion", "en_preparacion"]);
  });

  it("a member restricted to some sectors cannot move the whole order (FORBIDDEN, nothing changes)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await asignar(f, f.memberships.cocina, [c.sectores.cocina]);
    const id = await mixto(f, c);
    await f.as("mozo").mutation(pedidos.atenderPedido, { orderId: id, estado: "aceptado" });
    await expectRejectedUnchanged(
      f,
      () => f.as("cocina").mutation(pedidos.prepararPedido, { orderId: id, estado: "en_preparacion" }),
      "FORBIDDEN",
      OTRO_SECTOR,
    );
    expect((await getOrder(f, id))?.estado).toBe("aceptado");
  });
});

describe("S11: la cocina no puede anular ni borrar", () => {
  it("cocina cannot void an item nor cancel an order (FORBIDDEN, nothing changes)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const [milanesa] = await itemsOf(f, id);
    await expectRejectedUnchanged(
      f,
      () => f.as("cocina").mutation(pedidos.anularItem, { itemId: milanesa._id, motivo: "x" }),
      "FORBIDDEN",
      MSG.noPermission,
    );
    await expectRejectedUnchanged(
      f,
      () => f.as("cocina").mutation(pedidos.cancelar, { orderId: id, motivo: "x" }),
      "FORBIDDEN",
      MSG.noPermission,
    );
  });
});
