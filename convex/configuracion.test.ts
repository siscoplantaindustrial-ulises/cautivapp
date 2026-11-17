// @vitest-environment edge-runtime
import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIGURACION, getConfiguracion } from "./_lib/configuracion";
import { setup } from "./_test/access.fixture";

describe("L2: getConfiguracion", () => {
  it("returns the defaults when there is no row", async () => {
    const f = await setup();
    expect(await f.t.run((ctx) => getConfiguracion(ctx))).toEqual(DEFAULT_CONFIGURACION);
  });

  it("returns the stored row's values when it exists", async () => {
    const f = await setup();
    await f.t.run((ctx) =>
      ctx.db.insert("configuracion", { zonaHoraria: "UTC", moneda: "USD", redondeoCentavos: 100, cierreDia: "02:00" }),
    );
    expect(await f.t.run((ctx) => getConfiguracion(ctx))).toEqual({
      zonaHoraria: "UTC",
      moneda: "USD",
      redondeoCentavos: 100,
      cierreDia: "02:00",
    });
  });
});
