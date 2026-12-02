// @vitest-environment edge-runtime
import { describe, expect, it } from "vitest";
import { makeFunctionReference } from "convex/server";
import type { Id } from "./_generated/dataModel";
import { PERMISSIONS } from "./_lib/catalog";
import { MSG, expectRejectedUnchanged, setup } from "./_test/access.fixture";
import type { Fixture } from "./_test/access.fixture";

const m = (name: string) => makeFunctionReference<"mutation">(`staff:${name}`);
const list = makeFunctionReference<"query">("staff:list");
const rolesCreate = makeFunctionReference<"mutation">("roles:create");
const rolesUpdate = makeFunctionReference<"mutation">("roles:update");
const rolesList = makeFunctionReference<"query">("roles:list");

type Row = {
  membershipId: string;
  email: string | null;
  nombre: string | null;
  estado: string;
  rolClave: string;
  permisosExtra: string[];
};

const membershipRow = (f: Fixture, id: Id<"memberships">) =>
  f.t.run((ctx) => ctx.db.get(id));
const invitation = (f: Fixture, email: string, roleKey: "mozo" | "dueno" = "mozo") =>
  f.t.run((ctx) =>
    ctx.db.insert("memberships", { email, roleId: f.roles[roleKey], permisosExtra: [], estado: "invitada" }),
  );
/** A second active dueno, seeded. */
const secondOwner = (f: Fixture) =>
  f.t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { tokenIdentifier: "https://clerk.test|dueno2", email: "dueno2@example.com", nombre: "dueno2" });
    return ctx.db.insert("memberships", { userId, roleId: f.roles.dueno, permisosExtra: [], estado: "activa" });
  });
const deleted = async <T extends "memberships" | "roles">(f: Fixture, table: T, id: Id<T>) => {
  await f.t.run((ctx) => ctx.db.delete(id));
  return id;
};

describe("S11/R2: only users.manage manages staff and roles", () => {
  it("mozo, encargado and cocina are rejected on every staff and roles function, data unchanged", async () => {
    const f = await setup();
    const target = f.memberships.mozo;
    // Thunks: each call starts only when awaited, so no rejection is left unhandled.
    const calls = (key: "mozo" | "encargado" | "cocina") => {
      const u = f.as(key);
      return [
        () => u.query(list, {}),
        () => u.query(rolesList, {}),
        () => u.mutation(m("invite"), { email: "x@example.com", roleId: f.roles.mozo }),
        () => u.mutation(m("changeRole"), { membershipId: target, roleId: f.roles.cocina }),
        () => u.mutation(m("deactivate"), { membershipId: f.memberships.cocina }),
        () => u.mutation(m("reactivate"), { membershipId: f.memberships.desactivado }),
        () => u.mutation(m("revokeInvitation"), { membershipId: target }),
        () => u.mutation(m("setExtraPermissions"), { membershipId: target, permisos: ["orders.read"] }),
        () => u.mutation(rolesCreate, { clave: "nuevo", nombre: "Nuevo", permisos: [] }),
        () => u.mutation(rolesUpdate, { roleId: f.roles.mozo, nombre: "Otro" }),
      ];
    };
    for (const key of ["mozo", "encargado", "cocina"] as const) {
      for (const call of calls(key)) {
        await expectRejectedUnchanged(f, call, "FORBIDDEN", MSG.noPermission);
      }
    }
  });

  it("S19.2 an encargado without users.manage cannot assign itself users.manage", async () => {
    const f = await setup();
    await expectRejectedUnchanged(
      f,
      f.as("encargado").mutation(m("setExtraPermissions"), { membershipId: f.memberships.encargado, permisos: ["users.manage"] }),
      "FORBIDDEN",
      MSG.noPermission,
    );
  });
});

describe("staff:list", () => {
  it("lists members and invitations with role and extras, and no token", async () => {
    const f = await setup();
    await invitation(f, "pendiente@example.com");
    const rows = (await f.as("dueno").query(list, {})) as Row[];
    expect(rows).toHaveLength(7);
    const gestor = rows.find((r) => r.email === "gestor@example.com")!;
    expect(gestor).toMatchObject({ estado: "activa", rolClave: "encargado", permisosExtra: ["users.manage"] });
    const pending = rows.find((r) => r.email === "pendiente@example.com")!;
    expect(pending).toMatchObject({ estado: "invitada", rolClave: "mozo", nombre: null });
    expect(JSON.stringify(rows)).not.toContain("clerk.test");
  });
});

describe("staff:invite (E2, S15)", () => {
  it("creates an `invitada` membership with normalized email and no user", async () => {
    const f = await setup();
    await f.as("dueno").mutation(m("invite"), { email: "  Nuevo@Example.COM ", roleId: f.roles.cocina, permisosExtra: ["orders.read", "orders.read"] });
    const row = (await f.snapshot()).memberships.find((x) => x.email === "nuevo@example.com")!;
    expect(row).toMatchObject({ estado: "invitada", roleId: f.roles.cocina, permisosExtra: ["orders.read"] });
    expect(row.userId).toBeUndefined();
  });

  it("an invitation with role dueno is allowed for the dueno", async () => {
    const f = await setup();
    await f.as("dueno").mutation(m("invite"), { email: "otro@example.com", roleId: f.roles.dueno });
    expect((await f.snapshot()).memberships.some((x) => x.email === "otro@example.com")).toBe(true);
  });

  it("INVALID_INPUT: bad email, permission outside the catalog", async () => {
    const f = await setup();
    for (const email of ["", "sin-arroba", "a@b", "a b@example.com"]) {
      await expectRejectedUnchanged(f, f.as("dueno").mutation(m("invite"), { email, roleId: f.roles.mozo }), "INVALID_INPUT");
    }
    await expectRejectedUnchanged(
      f,
      f.as("dueno").mutation(m("invite"), { email: "a@example.com", roleId: f.roles.mozo, permisosExtra: ["no.existe"] }),
      "INVALID_INPUT",
    );
  });

  it("NOT_FOUND: the role id does not exist", async () => {
    const f = await setup();
    const gone = await f.t.run(async (ctx) => {
      const id = await ctx.db.insert("roles", { clave: "tmp", nombre: "Tmp", permisos: [], sistema: false });
      await ctx.db.delete(id);
      return id;
    });
    await expectRejectedUnchanged(f, f.as("dueno").mutation(m("invite"), { email: "a@example.com", roleId: gone }), "NOT_FOUND");
  });

  it("CONFLICT: email already invited, or already a member (case-insensitive)", async () => {
    const f = await setup();
    await invitation(f, "pendiente@example.com");
    await expectRejectedUnchanged(f, f.as("dueno").mutation(m("invite"), { email: "Pendiente@example.com", roleId: f.roles.mozo }), "CONFLICT");
    await expectRejectedUnchanged(f, f.as("dueno").mutation(m("invite"), { email: "mozo@example.com", roleId: f.roles.mozo }), "CONFLICT");
  });

  it("an email of a known user without membership can be invited", async () => {
    const f = await setup();
    await f.as("dueno").mutation(m("invite"), { email: "sinmembresia@example.com", roleId: f.roles.mozo });
    expect((await f.snapshot()).memberships.some((x) => x.email === "sinmembresia@example.com")).toBe(true);
  });

  it("R3 rule 1: a gestor cannot invite with a role or extras it does not hold", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, f.as("gestor").mutation(m("invite"), { email: "a@example.com", roleId: f.roles.dueno }), "FORBIDDEN", MSG.grant);
    await expectRejectedUnchanged(
      f,
      f.as("gestor").mutation(m("invite"), { email: "a@example.com", roleId: f.roles.mozo, permisosExtra: ["settings.manage"] }),
      "FORBIDDEN",
      MSG.grant,
    );
    await f.as("gestor").mutation(m("invite"), { email: "ok@example.com", roleId: f.roles.mozo, permisosExtra: ["users.manage"] });
    expect((await f.snapshot()).memberships.some((x) => x.email === "ok@example.com")).toBe(true);
  });
});

describe("staff:changeRole", () => {
  it("changes the role of another member", async () => {
    const f = await setup();
    await f.as("dueno").mutation(m("changeRole"), { membershipId: f.memberships.mozo, roleId: f.roles.encargado });
    expect((await membershipRow(f, f.memberships.mozo))!.roleId).toBe(f.roles.encargado);
  });

  it("NOT_FOUND: missing membership or role", async () => {
    const f = await setup();
    const gone = await deleted(f, "memberships", f.memberships.cocina);
    await expectRejectedUnchanged(f, f.as("dueno").mutation(m("changeRole"), { membershipId: gone, roleId: f.roles.mozo }), "NOT_FOUND");
  });

  it("R3 rule 1: a gestor cannot give a role with permissions it lacks", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, f.as("gestor").mutation(m("changeRole"), { membershipId: f.memberships.mozo, roleId: f.roles.dueno }), "FORBIDDEN", MSG.grant);
  });

  it("R3 rule 2: nobody changes their own role", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, f.as("gestor").mutation(m("changeRole"), { membershipId: f.memberships.gestor, roleId: f.roles.mozo }), "FORBIDDEN", MSG.self);
  });

  it("R3 rule 3: a gestor cannot change a second dueno", async () => {
    const f = await setup();
    const owner2 = await secondOwner(f);
    await expectRejectedUnchanged(f, f.as("gestor").mutation(m("changeRole"), { membershipId: owner2, roleId: f.roles.mozo }), "FORBIDDEN", MSG.higher);
  });

  it("R4: the only dueno cannot be demoted, not even by itself", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, f.as("dueno").mutation(m("changeRole"), { membershipId: f.memberships.dueno, roleId: f.roles.mozo }), "INVALID_TRANSITION", MSG.lastOwner);
  });

  it("R4: with two active duenos one can be demoted by the other", async () => {
    const f = await setup();
    const owner2 = await secondOwner(f);
    await f.as("dueno").mutation(m("changeRole"), { membershipId: owner2, roleId: f.roles.mozo });
    expect((await membershipRow(f, owner2))!.roleId).toBe(f.roles.mozo);
  });
});

describe("staff:deactivate / reactivate / revokeInvitation", () => {
  it("deactivate and reactivate move estado activa ↔ desactivada", async () => {
    const f = await setup();
    await f.as("dueno").mutation(m("deactivate"), { membershipId: f.memberships.mozo });
    expect((await membershipRow(f, f.memberships.mozo))!.estado).toBe("desactivada");
    await f.as("dueno").mutation(m("reactivate"), { membershipId: f.memberships.mozo });
    expect((await membershipRow(f, f.memberships.mozo))!.estado).toBe("activa");
  });

  it("S16: invalid transitions → INVALID_TRANSITION, unchanged", async () => {
    const f = await setup();
    const inv = await invitation(f, "pendiente@example.com");
    const d = f.as("dueno");
    await expectRejectedUnchanged(f, d.mutation(m("deactivate"), { membershipId: f.memberships.desactivado }), "INVALID_TRANSITION");
    await expectRejectedUnchanged(f, d.mutation(m("deactivate"), { membershipId: inv }), "INVALID_TRANSITION");
    await expectRejectedUnchanged(f, d.mutation(m("reactivate"), { membershipId: f.memberships.mozo }), "INVALID_TRANSITION");
    await expectRejectedUnchanged(f, d.mutation(m("reactivate"), { membershipId: inv }), "INVALID_TRANSITION");
    await expectRejectedUnchanged(f, d.mutation(m("revokeInvitation"), { membershipId: f.memberships.mozo }), "INVALID_TRANSITION");
  });

  it("revokeInvitation deletes the invitation row", async () => {
    const f = await setup();
    const inv = await invitation(f, "pendiente@example.com");
    await f.as("dueno").mutation(m("revokeInvitation"), { membershipId: inv });
    expect(await membershipRow(f, inv)).toBeNull();
  });

  it("NOT_FOUND on missing ids", async () => {
    const f = await setup();
    const gone = await deleted(f, "memberships", f.memberships.cocina);
    for (const name of ["deactivate", "reactivate", "revokeInvitation"]) {
      await expectRejectedUnchanged(f, f.as("dueno").mutation(m(name), { membershipId: gone }), "NOT_FOUND");
    }
  });

  it("S19.3 deactivating the only dueno → rejected (by itself and by a gestor), R4 before R3", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, f.as("dueno").mutation(m("deactivate"), { membershipId: f.memberships.dueno }), "INVALID_TRANSITION", MSG.lastOwner);
    await expectRejectedUnchanged(f, f.as("gestor").mutation(m("deactivate"), { membershipId: f.memberships.dueno }), "INVALID_TRANSITION", MSG.lastOwner);
  });

  it("R4: an invitation with role dueno does not count as an active dueno", async () => {
    const f = await setup();
    await invitation(f, "futuro@example.com", "dueno");
    await expectRejectedUnchanged(f, f.as("dueno").mutation(m("deactivate"), { membershipId: f.memberships.dueno }), "INVALID_TRANSITION", MSG.lastOwner);
  });

  it("R4: a deactivated dueno does not count either", async () => {
    const f = await setup();
    const owner2 = await secondOwner(f);
    await f.as("dueno").mutation(m("deactivate"), { membershipId: owner2 });
    await expectRejectedUnchanged(f, f.as("dueno").mutation(m("deactivate"), { membershipId: f.memberships.dueno }), "INVALID_TRANSITION", MSG.lastOwner);
  });

  it("R3 rule 2: with two duenos, nobody deactivates themselves", async () => {
    const f = await setup();
    await secondOwner(f);
    await expectRejectedUnchanged(f, f.as("dueno").mutation(m("deactivate"), { membershipId: f.memberships.dueno }), "FORBIDDEN", MSG.self);
    await expectRejectedUnchanged(f, f.as("gestor").mutation(m("deactivate"), { membershipId: f.memberships.gestor }), "FORBIDDEN", MSG.self);
  });

  it("R3 rule 3: a gestor cannot deactivate a member with more permissions", async () => {
    const f = await setup();
    const owner2 = await secondOwner(f);
    await expectRejectedUnchanged(f, f.as("gestor").mutation(m("deactivate"), { membershipId: owner2 }), "FORBIDDEN", MSG.higher);
  });

  it("R3 rule 3: a gestor cannot reactivate a desactivada dueno", async () => {
    const f = await setup();
    const owner2 = await secondOwner(f);
    await f.t.run((ctx) => ctx.db.patch(owner2, { estado: "desactivada" }));
    await expectRejectedUnchanged(f, f.as("gestor").mutation(m("reactivate"), { membershipId: owner2 }), "FORBIDDEN", MSG.higher);
  });

  it("a gestor can deactivate a member whose permissions it holds", async () => {
    const f = await setup();
    await f.as("gestor").mutation(m("deactivate"), { membershipId: f.memberships.cocina });
    expect((await membershipRow(f, f.memberships.cocina))!.estado).toBe("desactivada");
  });
});

describe("staff:setExtraPermissions", () => {
  it("replaces the extras (deduplicated) of another member", async () => {
    const f = await setup();
    await f.as("dueno").mutation(m("setExtraPermissions"), { membershipId: f.memberships.cocina, permisos: ["reports.read", "reports.read"] });
    expect((await membershipRow(f, f.memberships.cocina))!.permisosExtra).toEqual(["reports.read"]);
    await f.as("dueno").mutation(m("setExtraPermissions"), { membershipId: f.memberships.cocina, permisos: [] });
    expect((await membershipRow(f, f.memberships.cocina))!.permisosExtra).toEqual([]);
  });

  it("INVALID_INPUT outside the catalog; NOT_FOUND for a missing membership", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, f.as("dueno").mutation(m("setExtraPermissions"), { membershipId: f.memberships.cocina, permisos: ["nope"] }), "INVALID_INPUT");
    const gone = await deleted(f, "memberships", f.memberships.cocina);
    await expectRejectedUnchanged(f, f.as("dueno").mutation(m("setExtraPermissions"), { membershipId: gone, permisos: [] }), "NOT_FOUND");
  });

  it("R3 rule 1: nobody grants a permission it does not hold", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, f.as("gestor").mutation(m("setExtraPermissions"), { membershipId: f.memberships.cocina, permisos: ["settings.manage"] }), "FORBIDDEN", MSG.grant);
    await f.as("gestor").mutation(m("setExtraPermissions"), { membershipId: f.memberships.cocina, permisos: ["users.manage"] });
    expect((await membershipRow(f, f.memberships.cocina))!.permisosExtra).toEqual(["users.manage"]);
  });

  it("S19.2/R3 rule 2: a manager cannot give itself permissions, even ones it lacks", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, f.as("gestor").mutation(m("setExtraPermissions"), { membershipId: f.memberships.gestor, permisos: ["users.manage", "settings.manage"] }), "FORBIDDEN", MSG.self);
    await expectRejectedUnchanged(f, f.as("dueno").mutation(m("setExtraPermissions"), { membershipId: f.memberships.dueno, permisos: [] }), "FORBIDDEN", MSG.self);
  });

  it("R3 rule 3: a gestor cannot edit the extras of a member with more permissions", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, f.as("gestor").mutation(m("setExtraPermissions"), { membershipId: f.memberships.dueno, permisos: [] }), "FORBIDDEN", MSG.higher);
  });
});

describe("invitation rules apply to invitations too", () => {
  it("R3 rule 3: a gestor cannot revoke an invitation for a role with more permissions", async () => {
    const f = await setup();
    const inv = await invitation(f, "futuro@example.com", "dueno");
    await expectRejectedUnchanged(f, f.as("gestor").mutation(m("revokeInvitation"), { membershipId: inv }), "FORBIDDEN", MSG.higher);
    await f.as("dueno").mutation(m("revokeInvitation"), { membershipId: inv });
    expect(await membershipRow(f, inv)).toBeNull();
  });
});

describe("T6: the system role dueno grants the whole catalog, even with a stale stored row", () => {
  /** Stored dueno row without discounts.approve; the mozo user becomes an almost-owner: users.manage and everything but discounts.approve. */
  async function casiDueno() {
    const f = await setup();
    await f.t.run(async (ctx) => {
      await ctx.db.patch(f.roles.dueno, { permisos: PERMISSIONS.filter((p) => p !== "discounts.approve") });
      const roleId = await ctx.db.insert("roles", {
        clave: "casi",
        nombre: "Casi dueño",
        permisos: PERMISSIONS.filter((p) => p !== "discounts.approve"),
        sistema: false,
      });
      await ctx.db.patch(f.memberships.mozo, { roleId });
    });
    return f;
  }

  it("inviting as dueno without holding discounts.approve is FORBIDDEN and writes nothing", async () => {
    const f = await casiDueno();
    await expectRejectedUnchanged(
      f,
      f.as("mozo").mutation(m("invite"), { email: "nuevo@example.com", roleId: f.roles.dueno }),
      "FORBIDDEN",
      MSG.grant,
    );
  });

  it("moving a member to dueno without holding discounts.approve is FORBIDDEN and writes nothing", async () => {
    const f = await casiDueno();
    await expectRejectedUnchanged(
      f,
      f.as("mozo").mutation(m("changeRole"), { membershipId: f.memberships.cocina, roleId: f.roles.dueno }),
      "FORBIDDEN",
      MSG.grant,
    );
  });

  it("the real owner can still invite as dueno, and the invitation is audited", async () => {
    const f = await casiDueno();
    await f.as("dueno").mutation(m("invite"), { email: "nuevo@example.com", roleId: f.roles.dueno });
    const row = await f.t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).find((a) => a.accion === "staff.invite"));
    expect(row).toBeDefined();
  });
});
