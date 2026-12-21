import { expect, test } from "@playwright/test";
import { findBar } from "../bars";

const { copy } = findBar(process.env.BAR_ID ?? "la-cautiva")!;

// The e2e backend URL is unreachable on purpose, so staff screens never connect.
test.describe("RF4: staff screens warn when the backend is unreachable", () => {
  for (const ruta of ["/mozo", "/cocina", "/panel"]) {
    test(`${ruta} shows the banner after the grace period`, async ({ page }) => {
      await page.goto(ruta);
      await expect(page.getByText(copy.conexion.sinConexion)).toBeVisible({ timeout: 10_000 });
    });
  }

  test("going offline shows the banner immediately", async ({ page, context }) => {
    await page.goto("/panel");
    // /panel redirects to its first tab: cutting the network in between leaves the browser's own error page.
    await expect(page).toHaveURL(/\/panel\/.+/);
    await context.setOffline(true);
    await expect(page.getByText(copy.conexion.sinConexion)).toBeVisible({ timeout: 2_000 });
  });

  test("diners do not get the staff banner", async ({ page }) => {
    await page.goto("/");
    await page.waitForTimeout(6_000);
    await expect(page.getByText(copy.conexion.sinConexion)).toHaveCount(0);
  });
});
