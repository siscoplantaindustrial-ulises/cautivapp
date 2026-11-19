// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { DEFAULT_CONFIGURACION } from "./_lib/configuracion";
import { MENSAJES_VIANDAS } from "./_lib/viandas";
import { MSG, type Fixture, expectRejectedUnchanged, setup } from "./_test/access.fixture";

const menu = {
  semana: makeFunctionReference<"query">("viandasMenu:semana"),
  configuracion: makeFunctionReference<"query">("viandasMenu:configuracion"),
  guardarConfiguracion: makeFunctionReference<"mutation">("viandasMenu:guardarConfiguracion"),
  agregarPlato: makeFunctionReference<"mutation">("viandasMenu:agregarPlato"),
  editarPlato: makeFunctionReference<"mutation">("viandasMenu:editarPlato"),
  quitarPlato: makeFunctionReference<"mutation">("viandasMenu:quitarPlato"),
  copiarDia: makeFunctionReference<"mutation">("viandasMenu:copiarDia"),
};

/** Wall-clock time in Buenos Aires (UTC-3). 2026-11-19 is a Thursday. */
const ar = (fechaHora: string) => Date.parse(`${fechaHora}:00-03:00`);
const HOY = "2026-11-19";
const MANANA = "2026-11-20";
const milanesa = { nombre: "Milanesa", precio: 850000, cupo: 8, guarniciones: ["Puré", "Ensalada"] };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(ar(`${HOY}T09:00`));
});
afterEach(() => vi.useRealTimers());

async function diaConPlato(f: Fixture, fecha = HOY) {
  return (await f.as("dueno").mutation(menu.agregarPlato, { fecha, ...milanesa })) as Id<"viandaPlatos">;
}

/** The plato as listed by `semana`, without its id. */
const sinId = (platos: Array<Record<string, unknown>>) => platos.map((p) => Object.fromEntries(Object.entries(p).filter(([k]) => k !== "_id")));

const reservar = (f: Fixture, platoId: Id<"viandaPlatos">, reservados: number) =>
  f.t.run((ctx) => ctx.db.patch(platoId, { reservados }));

describe("S2 L20 L21: single franja and cierre", () => {
  const config = { cierre: "10:30", retiro: { desde: "12:30", hasta: "13:30" } };

  it("unconfigured, configuracion (products.read) is 11:00 and 12:00–14:00; no row is created", async () => {
    const f = await setup();
    expect(await f.as("cocina").query(menu.configuracion, {})).toEqual({ cierre: "11:00", retiro: { desde: "12:00", hasta: "14:00" } });
    expect(await f.t.run((ctx) => ctx.db.query("configuracion").collect())).toEqual([]);
  });

  it("guardarConfiguracion (settings.manage) saves it and creates the settings row with the bar defaults", async () => {
    const f = await setup();
    await f.as("dueno").mutation(menu.guardarConfiguracion, config);
    expect(await f.as("cocina").query(menu.configuracion, {})).toEqual(config);
    const rows = await f.t.run((ctx) => ctx.db.query("configuracion").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ ...DEFAULT_CONFIGURACION, viandas: config });
  });

  it("guardarConfiguracion keeps the rest of the settings row", async () => {
    const f = await setup();
    await f.t.run((ctx) => ctx.db.insert("configuracion", { zonaHoraria: "America/Argentina/Buenos_Aires", moneda: "USD", redondeoCentavos: 100, cierreDia: "05:00" }));
    await f.as("dueno").mutation(menu.guardarConfiguracion, config);
    const rows = await f.t.run((ctx) => ctx.db.query("configuracion").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ moneda: "USD", redondeoCentavos: 100, cierreDia: "05:00", viandas: config });
  });

  it("needs settings.manage; reading needs products.read", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(menu.guardarConfiguracion, config), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(f, () => f.t.query(menu.configuracion, {}), "UNAUTHENTICATED");
  });

  it("S11: a cierre not before the franja, or a franja not ending after it starts, is rejected and nothing is stored", async () => {
    const f = await setup();
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(menu.guardarConfiguracion, { cierre: "12:00", retiro: { desde: "12:00", hasta: "14:00" } }),
      "INVALID_INPUT",
      MENSAJES_VIANDAS.cierreTarde,
    );
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(menu.guardarConfiguracion, { cierre: "11:00", retiro: { desde: "14:00", hasta: "14:00" } }),
      "INVALID_INPUT",
      MENSAJES_VIANDAS.franjaInvalida,
    );
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(menu.guardarConfiguracion, { cierre: "11", retiro: { desde: "12:00", hasta: "14:00" } }),
      "INVALID_INPUT",
      MENSAJES_VIANDAS.horaInvalida,
    );
  });
});

describe("S2: week of the menu", () => {
  it("semana (products.read) lists 7 days with only their platos; a day is created by its first plato", async () => {
    const f = await setup();
    await diaConPlato(f, MANANA);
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
    expect(semana[0]).toEqual({ fecha: HOY, platos: [] });
    expect(Object.keys(semana[1]).sort()).toEqual(["fecha", "platos"]);
    expect(sinId(semana[1].platos)).toHaveLength(1);
    expect(await f.t.run((ctx) => ctx.db.query("viandaMenus").collect())).toEqual([expect.not.objectContaining({ cierre: expect.anything() })]);
  });

  it("a malformed week start is rejected, and semana needs authentication", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => f.as("dueno").query(menu.semana, { desde: "mañana" }), "INVALID_INPUT", MENSAJES_VIANDAS.fechaInvalida);
    await expectRejectedUnchanged(f, () => f.t.query(menu.semana, { desde: HOY }), "UNAUTHENTICATED");
  });

  it("a past or malformed day cannot get platos", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => f.as("dueno").mutation(menu.agregarPlato, { fecha: "2026-11-18", ...milanesa }), "INVALID_INPUT", MENSAJES_VIANDAS.diaPasado);
    await expectRejectedUnchanged(f, () => f.as("dueno").mutation(menu.agregarPlato, { fecha: "2026-02-30", ...milanesa }), "INVALID_INPUT", MENSAJES_VIANDAS.fechaInvalida);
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

  it("agregarPlato to an empty day creates the day (no horario needed)", async () => {
    const f = await setup();
    await f.as("dueno").mutation(menu.agregarPlato, { fecha: HOY, ...milanesa });
    expect(await f.t.run((ctx) => ctx.db.query("viandaMenus").collect())).toEqual([expect.objectContaining({ fecha: HOY })]);
  });

  it("S11: cupo 0 is rejected", async () => {
    const f = await setup();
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
  it("copiarDia copies the platos with no orders taken", async () => {
    const f = await setup();
    const platoId = await diaConPlato(f);
    await reservar(f, platoId, 4);
    await f.as("dueno").mutation(menu.copiarDia, { desde: HOY, hacia: MANANA });
    const [, manana] = await f.as("dueno").query(menu.semana, { desde: HOY });
    expect(sinId(manana.platos)).toEqual([
      { nombre: "Milanesa", precio: 850000, cupo: 8, reservados: 0, guarniciones: ["Puré", "Ensalada"], orden: 0 },
    ]);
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
