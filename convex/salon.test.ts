// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import type { Id } from "./_generated/dataModel";
import { MSG, expectRejectedUnchanged, setup, type Fixture } from "./_test/access.fixture";

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);

type Sector = { _id: Id<"salonSectors">; nombre: string; activo: boolean };
type Mesa = {
  _id: Id<"tables">;
  numero: number;
  sectorId: Id<"salonSectors"> | null;
  sector: string | null;
  qrId: string;
  activa: boolean;
  estado: "libre" | "ocupada";
};

const salon = {
  sectores: qry<Sector[]>("salon:sectores"),
  crearSector: mut<{ id: Id<"salonSectors"> }>("salon:crearSector"),
  actualizarSector: mut("salon:actualizarSector"),
  mesas: qry<Mesa[]>("salon:mesas"),
  crearMesas: mut<{ ids: Id<"tables">[] }>("salon:crearMesas"),
  actualizarMesa: mut("salon:actualizarMesa"),
  setMesaActiva: mut("salon:setMesaActiva"),
};

const auditDe = (f: Fixture, accion: string) =>
  f.t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).filter((r) => r.accion === accion));

describe("S1: salon sectors", () => {
  it("the owner creates, renames and deactivates sectors; staff with tables.open lists them", async () => {
    const f = await setup();
    const { id } = await f.as("dueno").mutation(salon.crearSector, { nombre: "  Vereda " });
    await f.as("dueno").mutation(salon.crearSector, { nombre: "Salón" });
    expect((await f.as("mozo").query(salon.sectores, {})).map((s) => [s.nombre, s.activo])).toEqual([
      ["Salón", true],
      ["Vereda", true],
    ]);
    await f.as("dueno").mutation(salon.actualizarSector, { sectorId: id, nombre: "Patio", activo: false });
    expect((await f.as("mozo").query(salon.sectores, {})).find((s) => s._id === id)).toMatchObject({
      nombre: "Patio",
      activo: false,
    });
    expect(await auditDe(f, "salonSectors.configure")).toHaveLength(3);
  });

  it("an empty or duplicated name is rejected and nothing changes", async () => {
    const f = await setup();
    await f.as("dueno").mutation(salon.crearSector, { nombre: "Salón" });
    await expectRejectedUnchanged(f, () => f.as("dueno").mutation(salon.crearSector, { nombre: "  " }), "INVALID_INPUT", "Poné un nombre.");
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(salon.crearSector, { nombre: "salón" }),
      "CONFLICT",
      "Ya existe un sector con ese nombre.",
    );
  });

  it("managing sectors needs settings.manage; listing needs tables.open", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(salon.crearSector, { nombre: "X" }), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(f, () => f.as("cocina").query(salon.sectores, {}), "FORBIDDEN", MSG.noPermission);
  });
});

describe("S1 + S7: tables", () => {
  it("creates tables with a random QR id that never carries the number, libre and active", async () => {
    const f = await setup();
    const { id: sector } = await f.as("dueno").mutation(salon.crearSector, { nombre: "Salón" });
    const { ids } = await f.as("dueno").mutation(salon.crearMesas, { numeros: [2, 1, 3], sectorId: sector });
    expect(ids).toHaveLength(3);
    const mesas = await f.as("mozo").query(salon.mesas, {});
    expect(mesas.map((m) => [m.numero, m.sector, m.activa, m.estado])).toEqual([
      [1, "Salón", true, "libre"],
      [2, "Salón", true, "libre"],
      [3, "Salón", true, "libre"],
    ]);
    const qrs = mesas.map((m) => m.qrId);
    for (const qr of qrs) expect(qr).toMatch(/^[0-9a-f]{32}$/);
    expect(new Set(qrs).size).toBe(3);
    // One audit row per created table.
    expect(await auditDe(f, "tables.configure")).toHaveLength(3);
  });

  it("a table without sector is allowed", async () => {
    const f = await setup();
    await f.as("dueno").mutation(salon.crearMesas, { numeros: [7] });
    expect(await f.as("mozo").query(salon.mesas, {})).toMatchObject([{ numero: 7, sectorId: null, sector: null }]);
  });

  it("rejects invalid, repeated or existing numbers and inactive sectors, changing nothing", async () => {
    const f = await setup();
    await f.as("dueno").mutation(salon.crearMesas, { numeros: [1] });
    const { id: viejo } = await f.as("dueno").mutation(salon.crearSector, { nombre: "Viejo" });
    await f.as("dueno").mutation(salon.actualizarSector, { sectorId: viejo, activo: false });
    const crear = (args: Args) => () => f.as("dueno").mutation(salon.crearMesas, args);
    const numeroInvalido = "El número de mesa tiene que ser un entero entre 1 y 999.";
    await expectRejectedUnchanged(f, crear({ numeros: [0] }), "INVALID_INPUT", numeroInvalido);
    await expectRejectedUnchanged(f, crear({ numeros: [1.5] }), "INVALID_INPUT", numeroInvalido);
    await expectRejectedUnchanged(f, crear({ numeros: [1000] }), "INVALID_INPUT", numeroInvalido);
    await expectRejectedUnchanged(f, crear({ numeros: [] }), "INVALID_INPUT", "Indicá al menos una mesa.");
    await expectRejectedUnchanged(f, crear({ numeros: [4, 4] }), "CONFLICT", "Ya existe la mesa 4.");
    await expectRejectedUnchanged(f, crear({ numeros: [2, 1] }), "CONFLICT", "Ya existe la mesa 1.");
    await expectRejectedUnchanged(f, crear({ numeros: [5], sectorId: viejo }), "INVALID_INPUT", "Ese sector no está activo.");
  });

  it("edits number and sector keeping the QR id; deactivates and reactivates", async () => {
    const f = await setup();
    const { ids } = await f.as("dueno").mutation(salon.crearMesas, { numeros: [1, 2] });
    const { id: sector } = await f.as("dueno").mutation(salon.crearSector, { nombre: "Patio" });
    const [antes] = await f.as("mozo").query(salon.mesas, {});
    await f.as("dueno").mutation(salon.actualizarMesa, { mesaId: ids[0], numero: 10, sectorId: sector });
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(salon.actualizarMesa, { mesaId: ids[1], numero: 10, sectorId: null }),
      "CONFLICT",
      "Ya existe la mesa 10.",
    );
    await f.as("dueno").mutation(salon.setMesaActiva, { mesaId: ids[1], activa: false });
    const despues = await f.as("mozo").query(salon.mesas, {});
    expect(despues.map((m) => [m.numero, m.sector, m.activa])).toEqual([
      [2, null, false],
      [10, "Patio", true],
    ]);
    expect(despues.find((m) => m._id === ids[0])?.qrId).toBe(antes.qrId);
    await f.as("dueno").mutation(salon.actualizarMesa, { mesaId: ids[0], numero: 10, sectorId: null });
    expect((await f.as("mozo").query(salon.mesas, {})).find((m) => m._id === ids[0])?.sector).toBeNull();
  });

  it("managing tables needs settings.manage; listing needs tables.open", async () => {
    const f = await setup();
    const { ids } = await f.as("dueno").mutation(salon.crearMesas, { numeros: [1] });
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(salon.crearMesas, { numeros: [2] }), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(
      f,
      () => f.as("encargado").mutation(salon.setMesaActiva, { mesaId: ids[0], activa: false }),
      "FORBIDDEN",
      MSG.noPermission,
    );
    await expectRejectedUnchanged(f, () => f.as("cocina").query(salon.mesas, {}), "FORBIDDEN", MSG.noPermission);
  });
});
