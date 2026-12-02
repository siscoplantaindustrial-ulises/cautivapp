// @vitest-environment edge-runtime
import { afterEach, describe, expect, it, vi } from "vitest";
import { MSG, expectRejectedUnchanged, setup } from "./_test/access.fixture";
import { carta, categoria, getDoc, producto } from "./_test/carta.helper";
import { SIN_VENCIMIENTO } from "./_lib/tiempo";

afterEach(() => vi.useRealTimers());

const at = (iso: string) => Date.parse(iso);
const clock = (iso: string) => vi.setSystemTime(at(iso));
const disponible = async (f: Awaited<ReturnType<typeof setup>>, categoryId: unknown) =>
  (await f.as("mozo").query(carta.products.listar, { categoryId }))[0].disponible;

describe("S5/R6/S15: agotado expires at the close of the bar's day", () => {
  it("S15: Cocina marca agotado; al día siguiente vuelve a estar disponible", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    clock("2025-06-10T21:00:00-03:00");
    const f = await setup();
    const cat = await categoria(f);
    const id = await producto(f, cat);
    await f.as("cocina").mutation(carta.disponibilidad.marcarAgotado, { productId: id, hastaNuevoAviso: false });
    expect((await getDoc(f, "products", id))?.agotadoHasta).toBe(at("2025-06-11T04:00:00-03:00"));
    expect(await disponible(f, cat)).toBe(false);
    clock("2025-06-11T00:30:00-03:00"); // past midnight, still the same bar day
    expect(await disponible(f, cat)).toBe(false);
    clock("2025-06-11T03:59:59-03:00");
    expect(await disponible(f, cat)).toBe(false);
    clock("2025-06-11T04:00:00-03:00"); // the 04:00 boundary
    expect(await disponible(f, cat)).toBe(true);
    clock("2025-06-11T12:00:00-03:00");
    expect(await disponible(f, cat)).toBe(true);
  });

  it("marked after midnight but before 04:00 it expires that same morning at 04:00", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    clock("2025-06-11T02:00:00-03:00");
    const f = await setup();
    const id = await producto(f, await categoria(f));
    await f.as("encargado").mutation(carta.disponibilidad.marcarAgotado, { productId: id, hastaNuevoAviso: false });
    expect((await getDoc(f, "products", id))?.agotadoHasta).toBe(at("2025-06-11T04:00:00-03:00"));
  });

  it("marked exactly at 04:00 it lasts until 04:00 of the next day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    clock("2025-06-11T04:00:00-03:00");
    const f = await setup();
    const id = await producto(f, await categoria(f));
    await f.as("dueno").mutation(carta.disponibilidad.marcarAgotado, { productId: id, hastaNuevoAviso: false });
    expect((await getDoc(f, "products", id))?.agotadoHasta).toBe(at("2025-06-12T04:00:00-03:00"));
  });

  it("hasta nuevo aviso never expires on its own, until marcarDisponible", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    clock("2025-06-10T21:00:00-03:00");
    const f = await setup();
    const cat = await categoria(f);
    const id = await producto(f, cat);
    await f.as("cocina").mutation(carta.disponibilidad.marcarAgotado, { productId: id, hastaNuevoAviso: true });
    expect((await getDoc(f, "products", id))?.agotadoHasta).toBe(SIN_VENCIMIENTO);
    clock("2025-07-20T12:00:00-03:00");
    expect(await disponible(f, cat)).toBe(false);
    await f.as("cocina").mutation(carta.disponibilidad.marcarDisponible, { productId: id });
    expect((await getDoc(f, "products", id))?.agotadoHasta).toBeUndefined();
    expect(await disponible(f, cat)).toBe(true);
  });

  it("uses the bar's configuracion row when there is one (zone and closing time)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    clock("2025-06-10T21:00:00-03:00");
    const f = await setup();
    await f.t.run((ctx) =>
      ctx.db.insert("configuracion", { zonaHoraria: "Europe/Madrid", moneda: "EUR", redondeoCentavos: 500, cierreDia: "05:30" }),
    );
    const id = await producto(f, await categoria(f));
    await f.as("dueno").mutation(carta.disponibilidad.marcarAgotado, { productId: id, hastaNuevoAviso: false });
    expect((await getDoc(f, "products", id))?.agotadoHasta).toBe(at("2025-06-11T05:30:00+02:00"));
  });

  it("is idempotent: marking available twice, or agotado twice, is not an error; availability does not bump version or write audit", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f));
    await f.as("cocina").mutation(carta.disponibilidad.marcarDisponible, { productId: id });
    await f.as("cocina").mutation(carta.disponibilidad.marcarAgotado, { productId: id, hastaNuevoAviso: false });
    await f.as("cocina").mutation(carta.disponibilidad.marcarAgotado, { productId: id, hastaNuevoAviso: false });
    expect((await getDoc(f, "products", id))?.version).toBe(1);
    expect(await f.t.run((ctx) => ctx.db.query("auditLog").collect())).toEqual([]);
  });

  it("unknown product is NOT_FOUND and changes nothing", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f));
    await f.as("dueno").mutation(carta.products.eliminar, { productId: id });
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(carta.disponibilidad.marcarAgotado, { productId: id, hastaNuevoAviso: false }), "NOT_FOUND");
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(carta.disponibilidad.marcarDisponible, { productId: id }), "NOT_FOUND");
  });
});

describe("S13: products.availability", () => {
  it("cocina, encargado and dueno may; mozo may not (FORBIDDEN, nothing changes)", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f));
    for (const who of ["cocina", "encargado", "dueno"] as const) {
      await f.as(who).mutation(carta.disponibilidad.marcarAgotado, { productId: id, hastaNuevoAviso: true });
      await f.as(who).mutation(carta.disponibilidad.marcarDisponible, { productId: id });
    }
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(carta.disponibilidad.marcarAgotado, { productId: id, hastaNuevoAviso: true }), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(carta.disponibilidad.marcarDisponible, { productId: id }), "FORBIDDEN", MSG.noPermission);
  });

  it("editing a product (products.write) does not touch agotadoHasta", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f));
    await f.as("cocina").mutation(carta.disponibilidad.marcarAgotado, { productId: id, hastaNuevoAviso: true });
    await f.as("dueno").mutation(carta.products.actualizar, { productId: id, versionVista: 1, nombre: "Nuevo" });
    expect((await getDoc(f, "products", id))?.agotadoHasta).toBe(SIN_VENCIMIENTO);
  });
});
