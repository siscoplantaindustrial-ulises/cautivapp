import { expect, test } from "@playwright/test";

const html = (page: import("@playwright/test").Page) => page.locator("html");

// Computed colors of the design (bars/la-cautiva/theme.ts, dia clima): page #0A0A0A, panel bar #DDAF3D,
// cards #DDB03F, text on the bar and on the cards #0A0A0A.
const NEGRO_PAGINA = "rgb(10, 10, 10)";
const BARRA_PANEL = "rgb(221, 175, 61)";
const TARJETA = "rgb(221, 176, 63)";
const TEXTO_SOBRE_TARJETA = "rgb(10, 10, 10)";

test.describe("rediseno-ui S4: fixed climas, día by default", () => {
  test("the diner screens render día and do not switch as time passes", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-11-16T23:30:00Z") }); // 20:30 in Buenos Aires
    await page.goto("/");
    await expect(html(page)).toHaveAttribute("data-clima", "dia");
    await page.clock.runFor(2 * 60_000);
    await expect(html(page)).toHaveAttribute("data-clima", "dia");
  });

  test("the carta renders día in the morning too", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-11-16T10:30:00Z")); // 07:30 in Buenos Aires
    await page.goto("/carta");
    await expect(html(page)).toHaveAttribute("data-clima", "dia");
  });

  test("the kitchen is día too: black page, the only noche area is the Portada photo band", async ({ page }) => {
    await page.goto("/cocina");
    await expect(html(page)).toHaveAttribute("data-clima", "dia");
    await expect(page.locator("body")).toHaveCSS("background-color", NEGRO_PAGINA);
    // The kitchen may show a Portada band (a noche photo band by design); nothing else is noche.
    await expect(page.locator('[data-clima="noche"]:not(.portada)')).toHaveCount(0);
  });

  test("the owner panel bar is gold with dark text, and the page behind it is black", async ({ page }) => {
    await page.goto("/panel");
    await expect(html(page)).toHaveAttribute("data-clima", "dia");
    // Desktop: the gold sidebar (`.barra`) holds the navigation. Phone: the gold bottom bar is the navigation.
    const barra = page.locator(".barra:visible").first();
    await expect(barra).toBeVisible();
    await expect(barra).toHaveCSS("background-color", BARRA_PANEL);
    await expect(barra).toHaveCSS("color", TEXTO_SOBRE_TARJETA);
    await expect(page.locator("body")).toHaveCSS("background-color", NEGRO_PAGINA);
  });

  test("a card is yellow with black text", async ({ page }) => {
    await page.goto("/");
    const tarjeta = page.locator(".papel:visible").first();
    await expect(tarjeta).toBeVisible();
    await expect(tarjeta).toHaveCSS("background-color", TARJETA);
    await expect(tarjeta).toHaveCSS("color", TEXTO_SOBRE_TARJETA);
  });
});
