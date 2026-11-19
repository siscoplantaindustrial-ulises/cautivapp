// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { MENSAJES_VIANDAS } from "./_lib/viandas";
import { MSG, type Fixture, expectRejectedUnchanged, setup } from "./_test/access.fixture";

const menu = {
  semana: makeFunctionReference<"query">("viandasMenu:semana"),
  guardarDia: makeFunctionReference<"mutation">("viandasMenu:guardarDia"),
  agregarPlato: makeFunctionReference<"mutation">("viandasMenu:agregarPlato"),
  editarPlato: makeFunctionReference<"mutation">("viandasMenu:editarPlato"),
  quitarPlato: makeFunctionReference<"mutation">("viandasMenu:quitarPlato"),
  copiarDia: makeFunctionReference<"mutation">("viandasMenu:copiarDia"),
};

/** Wall-clock time in Buenos Aires (UTC-3). 2026-11-19 is a Thursday. */
const ar = (fechaHora: string) => Date.parse(`${fechaHora}:00-03:00`);
const HOY = "2026-11-19";
const MANANA = "2026-11-20";
const franjas = [
  { desde: "12:00", hasta: "12:30" },
  { desde: "12:30", hasta: "13:00" },
];
const milanesa = { nombre: "Milanesa", precio: 850000, cupo: 8, guarniciones: ["Puré", "Ensalada"] };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(ar(`${HOY}T09:00`));
});
afterEach(() => vi.useRealTimers());

async function diaConPlato(f: Fixture, fecha = HOY) {
  await f.as("dueno").mutation(menu.guardarDia, { fecha, franjas });
  return (await f.as("dueno").mutation(menu.agregarPlato, { fecha, ...milanesa })) as Id<"viandaPlatos">;
}

/** The plato as listed by `semana`, without its id. */
const sinId = (platos: Array<Record<string, unknown>>) => platos.map((p) => Object.fromEntries(Object.entries(p).filter(([k]) => k !== "_id")));

const reservar = (f: Fixture, platoId: Id<"viandaPlatos">, reservados: number) =>
  f.t.run((ctx) => ctx.db.patch(platoId, { reservados }));

describe("S2: day of the menu", () => {
  it("guardarDia (products.write) creates the day with cierre 11:00 by default; semana (products.read) lists 7 days", async () => {
    const f = await setup();
    await f.as("dueno").mutation(menu.guardarDia, { fecha: MANANA, franjas });
    const semana = await f.as("cocina").query(menu.semana, { desde: HOY });
    expect(semana.map((d: { fecha: string }) => d.fecha)).toEqual([
      "2026-11-19",
      "2026-11-20",
      "2026-11-21",
      "2026-11-22",
      "2026-11-23",
      "2026-11-24",
      "2026-11-25",
    ]);
    expect(semana[0]).toEqual({ fecha: HOY, menu: null, platos: [] });
    expect(semana[1]).toEqual({ fecha: MANANA, menu: { cierre: "11:00", franjas }, platos: [] });
  });

  it("guardarDia again edits the same day; franjas are stored in order", async () => {
    const f = await setup();
    await f.as("dueno").mutation(menu.guardarDia, { fecha: HOY, franjas });
    await f.as("dueno").mutation(menu.guardarDia, { fecha: HOY, cierre: "10:30", franjas: [franjas[1], franjas[0]] });
    expect(await f.t.run((ctx) => ctx.db.query("viandaMenus").collect())).toHaveLength(1);
    const [dia] = await f.as("dueno").query(menu.semana, { desde: HOY });
    expect(dia.menu).toEqual({ cierre: "10:30", franjas });
  });

  it("§7: loading menus needs products.write; reading needs products.read", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(menu.guardarDia, { fecha: HOY, franjas }), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(f, () => f.t.query(menu.semana, { desde: HOY }), "UNAUTHENTICATED");
  });

  it("S11: a cierre not before the first franja is rejected and nothing is stored", async () => {
    const f = await setup();
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(menu.guardarDia, { fecha: HOY, cierre: "12:00", franjas }),
      "INVALID_INPUT",
      MENSAJES_VIANDAS.cierreTarde,
    );
  });

  it("a past or malformed day is rejected", async () => {
    const f = await setup();
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(menu.guardarDia, { fecha: "2026-11-18", franjas }),
      "INVALID_INPUT",
      MENSAJES_VIANDAS.diaPasado,
    );
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(menu.guardarDia, { fecha: "2026-02-30", franjas }),
      "INVALID_INPUT",
      MENSAJES_VIANDAS.fechaInvalida,
    );
    await expectRejectedUnchanged(f, () => f.as("dueno").query(menu.semana, { desde: "mañana" }), "INVALID_INPUT", MENSAJES_VIANDAS.fechaInvalida);
  });
});

describe("S2 S11: platos of a day", () => {
  it("agregarPlato adds a plato with its guarniciones, precio and cupo, in order", async () => {
    const f = await setup();
    await diaConPlato(f);
    await f.as("dueno").mutation(menu.agregarPlato, { fecha: HOY, nombre: "Tarta de verdura", precio: 700000, cupo: 5, guarniciones: [] });
    const [dia] = await f.as("dueno").query(menu.semana, { desde: HOY });
    expect(sinId(dia.platos)).toEqual([
      { nombre: "Milanesa", precio: 850000, cupo: 8, reservados: 0, guarniciones: ["Puré", "Ensalada"], orden: 0 },
      { nombre: "Tarta de verdura", precio: 700000, cupo: 5, reservados: 0, guarniciones: [], orden: 1 },
    ]);
  });

  it("agregarPlato needs the day's horario first", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => f.as("dueno").mutation(menu.agregarPlato, { fecha: HOY, ...milanesa }), "CONFLICT", MENSAJES_VIANDAS.sinMenu);
  });

  it("S11: cupo 0 is rejected", async () => {
    const f = await setup();
    await f.as("dueno").mutation(menu.guardarDia, { fecha: HOY, franjas });
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(menu.agregarPlato, { fecha: HOY, ...milanesa, cupo: 0 }),
      "INVALID_INPUT",
      MENSAJES_VIANDAS.cupoInvalido,
    );
  });

  it("editarPlato replaces the plato and keeps reservados", async () => {
    const f = await setup();
    const platoId = await diaConPlato(f);
    await reservar(f, platoId, 3);
    await f.as("dueno").mutation(menu.editarPlato, { platoId, nombre: "Milanesa napo", precio: 900000, cupo: 3, guarniciones: ["Papas"] });
    const plato = await f.t.run((ctx) => ctx.db.get(platoId));
    expect(plato).toMatchObject({ nombre: "Milanesa napo", precio: 900000, cupo: 3, reservados: 3, guarniciones: ["Papas"], orden: 0 });
  });

  it("editarPlato cannot leave the cupo below the viandas already ordered", async () => {
    const f = await setup();
    const platoId = await diaConPlato(f);
    await reservar(f, platoId, 3);
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(menu.editarPlato, { platoId, ...milanesa, cupo: 2 }),
      "INVALID_INPUT",
      MENSAJES_VIANDAS.cupoMenorAPedidos(3),
    );
  });

  it("quitarPlato removes a plato without orders; one with orders stays", async () => {
    const f = await setup();
    const platoId = await diaConPlato(f);
    await reservar(f, platoId, 1);
    await expectRejectedUnchanged(f, () => f.as("dueno").mutation(menu.quitarPlato, { platoId }), "CONFLICT", MENSAJES_VIANDAS.platoConPedidos);
    await reservar(f, platoId, 0);
    await f.as("dueno").mutation(menu.quitarPlato, { platoId });
    expect(await f.t.run((ctx) => ctx.db.get(platoId))).toBeNull();
  });

  it("platos of a past day cannot be edited or removed", async () => {
    const f = await setup();
    const platoId = await diaConPlato(f);
    vi.setSystemTime(ar(`${MANANA}T09:00`));
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(menu.editarPlato, { platoId, ...milanesa }),
      "INVALID_INPUT",
      MENSAJES_VIANDAS.diaPasado,
    );
    await expectRejectedUnchanged(f, () => f.as("dueno").mutation(menu.quitarPlato, { platoId }), "INVALID_INPUT", MENSAJES_VIANDAS.diaPasado);
  });

  it("plato mutations need products.write", async () => {
    const f = await setup();
    const platoId = await diaConPlato(f);
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(menu.agregarPlato, { fecha: HOY, ...milanesa }), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(menu.editarPlato, { platoId, ...milanesa }), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(menu.quitarPlato, { platoId }), "FORBIDDEN", MSG.noPermission);
  });
});

describe("RF1: copy a day", () => {
  it("copiarDia copies cierre, franjas and platos with no orders taken", async () => {
    const f = await setup();
    const platoId = await diaConPlato(f);
    await reservar(f, platoId, 4);
    await f.as("dueno").mutation(menu.copiarDia, { desde: HOY, hacia: MANANA });
    const [, manana] = await f.as("dueno").query(menu.semana, { desde: HOY });
    expect(manana.menu).toEqual({ cierre: "11:00", franjas });
    expect(sinId(manana.platos)).toEqual([
      { nombre: "Milanesa", precio: 850000, cupo: 8, reservados: 0, guarniciones: ["Puré", "Ensalada"], orden: 0 },
    ]);
  });

  it("copiarDia replaces the horario of a target day without platos", async () => {
    const f = await setup();
    await diaConPlato(f);
    await f.as("dueno").mutation(menu.guardarDia, { fecha: MANANA, cierre: "09:00", franjas: [{ desde: "13:00", hasta: "14:00" }] });
    await f.as("dueno").mutation(menu.copiarDia, { desde: HOY, hacia: MANANA });
    expect(await f.t.run((ctx) => ctx.db.query("viandaMenus").collect())).toHaveLength(2);
    const [, manana] = await f.as("dueno").query(menu.semana, { desde: HOY });
    expect(manana.menu).toEqual({ cierre: "11:00", franjas });
  });

  it("copiarDia rejects a target with platos, an empty source and a past target", async () => {
    const f = await setup();
    await diaConPlato(f);
    await diaConPlato(f, MANANA);
    await expectRejectedUnchanged(f, () => f.as("dueno").mutation(menu.copiarDia, { desde: HOY, hacia: MANANA }), "CONFLICT", MENSAJES_VIANDAS.destinoConMenu);
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(menu.copiarDia, { desde: "2026-11-25", hacia: "2026-11-26" }),
      "CONFLICT",
      MENSAJES_VIANDAS.origenVacio,
    );
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(menu.copiarDia, { desde: HOY, hacia: "2026-11-18" }),
      "INVALID_INPUT",
      MENSAJES_VIANDAS.diaPasado,
    );
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(menu.copiarDia, { desde: HOY, hacia: "2026-11-21" }), "FORBIDDEN", MSG.noPermission);
  });
});
