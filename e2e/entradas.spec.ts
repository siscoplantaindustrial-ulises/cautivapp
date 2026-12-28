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

  test("Hoy shows the bar name once (the hero); other diner screens keep the header logo", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: bar.nombre, exact: true })).toHaveCount(0);
    await page.goto("/carta");
    await expect(page.getByRole("link", { name: bar.nombre, exact: true })).toBeVisible();
  });

  test("Hoy fills tall screens: content is vertically centered and grows with the screen", async ({ page }) => {
    const tamanoLogo = async () => (await page.getByTestId("hoy").locator("img").first().boundingBox())!.height;

    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto("/");
    const chico = await tamanoLogo();

    await page.setViewportSize({ width: 412, height: 915 });
    await page.reload();
    expect(await tamanoLogo()).toBeGreaterThan(chico);

    const contenido = (await page.getByTestId("hoy").boundingBox())!;
    const main = (await page.locator("main").boundingBox())!;
    const nav = (await page.getByRole("navigation", { name: bar.nombre }).boundingBox())!;
    const arriba = contenido.y - main.y;
    const abajo = nav.y - (contenido.y + contenido.height);
    expect(Math.abs(arriba - abajo)).toBeLessThan(48);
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
      if (ruta === "/panel") {
        // /panel has no screen of its own: it redirects to the first visible tab (panel-contadores S1).
        const primera = copy.panel.nav.find((i) => i.disponible)!;
        await expect(page).toHaveURL(new RegExp(primera.href + "$"));
      } else if ("cargando" in seccion) {
        // /mozo and /cocina are live: without a backend they stay loading, else they are empty.
        await expect(page.getByText(seccion.vacio.titulo).or(page.getByText(seccion.cargando))).toBeVisible();
      }
      if ("nav" in seccion) {
        await expect(page.getByRole("navigation", { name: seccion.titulo })).toBeVisible();
      }
    });
  }
});

test("quejas y reseñas: Hoy links to the form, which says it is anonymous and asks for a text", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: copy.opiniones.enlace }).click();
  await expect(page).toHaveURL(/\/opiniones$/);
  await expect(page.getByRole("heading", { level: 1, name: copy.opiniones.titulo })).toBeVisible();
  await expect(page.getByText(copy.opiniones.anonimo)).toBeVisible();
  await page.getByRole("button", { name: copy.opiniones.enviar }).click();
  await expect(page.getByText("Escribí algo antes de enviar.")).toBeVisible();
  await page.goto("/panel/opiniones");
  await expect(page.getByRole("heading", { name: copy.acceso.sinAcceso.titulo })).toBeVisible();
});

test("S10: unknown routes show the branded not-found page", async ({ page }) => {
  const response = await page.goto("/no-existe-esta-pagina");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: copy.errores.noEncontradoTitulo })).toBeVisible();
  await expect(page.getByRole("link", { name: copy.errores.volverAlInicio })).toBeVisible();
});
