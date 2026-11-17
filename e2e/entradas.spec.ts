import { expect, test } from "@playwright/test";
import { findBar } from "../bars";

const { bar, copy } = findBar(process.env.BAR_ID ?? "la-cautiva")!;

test.describe("RF1: the four entries load with their layout and navigation", () => {
  test("diner (/) shows the bottom bar with every section", async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: bar.nombre });
    for (const item of copy.comensal.nav) {
      await expect(nav.getByRole("link", { name: item.label })).toBeVisible();
    }
    await expect(nav.getByRole("link", { name: copy.comensal.nav[0].label })).toHaveAttribute("aria-current", "page");
  });

  test("S4: Hoy shows the vianda del día and promos sections, empty until those features load them", async ({ page }) => {
    await page.goto("/");
    const { hoy } = copy.comensal;
    for (const seccion of [hoy.vianda, hoy.promos]) {
      const region = page.getByRole("region", { name: seccion.titulo });
      await expect(region).toBeVisible();
      await expect(region.getByText(seccion.vacio)).toBeVisible();
    }
    await page.getByRole("link", { name: hoy.verCarta }).click();
    await expect(page).toHaveURL(/\/carta$/);
  });

  test("diner tabs navigate", async ({ page }) => {
    await page.goto("/");
    const carta = copy.comensal.nav.find((i) => i.href === "/carta")!;
    await page.getByRole("navigation", { name: bar.nombre }).getByRole("link", { name: carta.label }).click();
    await expect(page).toHaveURL(/\/carta$/);
    await expect(page.getByRole("heading", { level: 1, name: carta.label })).toBeVisible();
  });

  for (const [ruta, seccion] of [
    ["/mozo", copy.mozo],
    ["/cocina", copy.cocina],
    ["/panel", copy.panel],
  ] as const) {
    test(`${ruta} loads its own layout`, async ({ page }) => {
      await page.goto(ruta);
      await expect(page.getByRole("link", { name: new RegExp(seccion.titulo) }).first()).toBeVisible();
      await expect(page.getByText(seccion.vacio.titulo)).toBeVisible();
      if ("nav" in seccion) {
        await expect(page.getByRole("navigation", { name: seccion.titulo })).toBeVisible();
      }
    });
  }
});

test("S10: unknown routes show the branded not-found page", async ({ page }) => {
  const response = await page.goto("/no-existe-esta-pagina");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: copy.errores.noEncontradoTitulo })).toBeVisible();
  await expect(page.getByRole("link", { name: copy.errores.volverAlInicio })).toBeVisible();
});
