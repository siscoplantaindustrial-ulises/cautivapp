import { expect, test } from "@playwright/test";

const html = (page: import("@playwright/test").Page) => page.locator("html");

test.describe("RF3: the clima is always noche", () => {
  test("midday renders noche and it does not switch to día as time passes", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-11-16T15:00:00Z") }); // 12:00 in Buenos Aires
    await page.goto("/");
    await expect(html(page)).toHaveAttribute("data-clima", "noche");
    await page.clock.runFor(2 * 60_000);
    await expect(html(page)).toHaveAttribute("data-clima", "noche");
  });

  test("morning, when día used to start, still renders noche", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-11-16T10:30:00Z")); // 07:30 in Buenos Aires
    await page.goto("/carta");
    await expect(html(page)).toHaveAttribute("data-clima", "noche");
  });
});
