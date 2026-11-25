import { expect, test } from "@playwright/test";

const html = (page: import("@playwright/test").Page) => page.locator("html");

test.describe("rediseno-ui S4: fixed climas, paper by default", () => {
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

  test("the kitchen is always dark", async ({ page }) => {
    await page.goto("/cocina");
    await expect(page.locator('[data-clima="noche"]').first()).toBeVisible();
  });

  test("the owner panel sidebar is dark and its content is paper", async ({ page }) => {
    await page.goto("/panel");
    await expect(html(page)).toHaveAttribute("data-clima", "dia");
    // Desktop: the dark sidebar contains the navigation. Phone: the bottom bar is itself the dark navigation.
    const lateral = page
      .locator('[data-clima="noche"]')
      .filter({ has: page.getByRole("navigation") })
      .or(page.locator('nav[data-clima="noche"]'));
    await expect(lateral.first()).toBeVisible();
  });
});
