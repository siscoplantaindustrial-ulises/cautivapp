// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setup } from "./_test/access.fixture";
import { OPINIONES_MSG, OPINIONES_POR_VENTANA, OPINION_MAX, OPINION_VENTANA_MS } from "./_lib/opiniones";

const enviar = makeFunctionReference<"mutation", { texto: string }, null>("opiniones:enviar");
const lista = makeFunctionReference<"query">("opiniones:lista");
const pagina = { paginationOpts: { numItems: 10, cursor: null } };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  // 23:30 in Buenos Aires: already the next day in UTC.
  vi.setSystemTime(Date.parse("2026-12-28T23:30:00-03:00"));
});
afterEach(() => vi.useRealTimers());

describe("opiniones", () => {
  it("stores only the text, also when the sender is signed in", async () => {
    const f = await setup();
    await f.t.mutation(enviar, { texto: "  Muy rico todo  " });
    await f.as("mozo").mutation(enviar, { texto: "Con sesión" });
    const filas = await f.t.run((ctx) => ctx.db.query("opiniones").collect());
    expect(filas.map((o) => o.texto)).toEqual(["Muy rico todo", "Con sesión"]);
    for (const o of filas) expect(Object.keys(o).sort()).toEqual(["_creationTime", "_id", "texto"]);
  });

  it("rejects empty and too long texts; an emoji counts as one", async () => {
    const f = await setup();
    await expect(f.t.mutation(enviar, { texto: "  \n " })).rejects.toThrow(OPINIONES_MSG.vacia);
    await expect(f.t.mutation(enviar, { texto: "a".repeat(OPINION_MAX + 1) })).rejects.toThrow(OPINIONES_MSG.larga);
    await f.t.mutation(enviar, { texto: "🌙".repeat(OPINION_MAX) });
    expect(await f.t.run((ctx) => ctx.db.query("opiniones").collect())).toHaveLength(1);
  });

  it("limits a flood for the whole bar and opens again after the window", async () => {
    const f = await setup();
    for (let i = 0; i < OPINIONES_POR_VENTANA; i++) await f.t.mutation(enviar, { texto: `n ${i}` });
    await expect(f.t.mutation(enviar, { texto: "otra" })).rejects.toThrow(OPINIONES_MSG.muchas);
    vi.setSystemTime(Date.now() + OPINION_VENTANA_MS + 1000);
    await f.t.mutation(enviar, { texto: "otra" });
  });

  it("the owner reads them newest first, with the bar's day and no time", async () => {
    const f = await setup();
    await f.t.mutation(enviar, { texto: "primera" });
    vi.setSystemTime(Date.now() + 60 * 60_000);
    await f.t.mutation(enviar, { texto: "segunda" });
    const { page } = await f.as("dueno").query(lista, pagina);
    expect(page).toEqual([
      { id: expect.any(String), texto: "segunda", dia: "2026-12-29" },
      { id: expect.any(String), texto: "primera", dia: "2026-12-28" },
    ]);
  });

  it("nobody else can read them", async () => {
    const f = await setup();
    await expect(f.t.query(lista, pagina)).rejects.toThrow();
    for (const quien of ["encargado", "mozo", "cocina", "desactivado", "sinMembresia"] as const) {
      await expect(f.as(quien).query(lista, pagina)).rejects.toThrow();
    }
  });
});
