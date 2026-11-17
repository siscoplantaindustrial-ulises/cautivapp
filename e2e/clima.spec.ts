import { expect, test } from "@playwright/test";
import { findBar } from "../bars";

const { bar, copy } = findBar(process.env.BAR_ID ?? "la-cautiva")!;
const html = (page: import("@playwright/test").Page) => page.locator("html");

test.describe("RF3 / R2: clima follows the tenant clock", () => {
  // Device in Tokyo: 23:30 UTC is 08:30 there (day) but 20:30 in the tenant zone (night).
  test.use({ timezoneId: "Asia/Tokyo" });

  test("uses the tenant time zone, not the device's", async ({ page }) => {
    test.skip(bar.zonaHoraria !== "America/Argentina/Buenos_Aires", "instant chosen for UTC-3");
    await page.clock.setFixedTime(new Date("2026-11-16T23:30:00Z"));
    await page.goto("/");
    await expect(html(page)).toHaveAttribute("data-clima", "noche");

    await page.clock.setFixedTime(new Date("2026-11-16T15:00:00Z")); // 12:00 tenant
    await page.reload();
    await expect(html(page)).toHaveAttribute("data-clima", "dia");
  });

  test("changes by itself when the configured hour arrives", async ({ page }) => {
    test.skip(bar.zonaHoraria !== "America/Argentina/Buenos_Aires", "instant chosen for UTC-3");
    await page.clock.install({ time: new Date("2026-11-16T21:58:30Z") }); // 18:58:30 tenant
    await page.goto("/");
    await expect(html(page)).toHaveAttribute("data-clima", "dia");
    await page.clock.runFor(2 * 60_000);
    await expect(html(page)).toHaveAttribute("data-clima", "noche");
  });
});

test("RF3: a manual choice persists on the device", async ({ page }) => {
  await page.goto("/");
  const grupo = page.getByRole("radiogroup", { name: copy.clima.titulo }).first();
  await grupo.getByRole("radio", { name: copy.clima.dia }).click();
  await expect(html(page)).toHaveAttribute("data-clima", "dia");

  await page.reload();
  await expect(html(page)).toHaveAttribute("data-clima", "dia");
  await expect(grupo.getByRole("radio", { name: copy.clima.dia })).toHaveAttribute("aria-checked", "true");

  await grupo.getByRole("radio", { name: copy.clima.noche }).click();
  await page.goto("/mozo");
  await expect(html(page)).toHaveAttribute("data-clima", "noche");

  await page.getByRole("radiogroup", { name: copy.clima.titulo }).getByRole("radio", { name: copy.clima.automatico }).click();
  await expect(html(page)).toHaveAttribute("data-clima-modo", "auto");
  expect(await page.evaluate(() => localStorage.getItem("clima"))).toBeNull();
});
