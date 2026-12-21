import { expect, test } from "@playwright/test";
import { findBar } from "../bars";

const { copy } = findBar(process.env.BAR_ID ?? "la-cautiva")!;

// Only what does not need a backend: the waiter's app opens without network. Queue and sends: lib/sin-conexion, convex/modoOffline.
test.describe("modo-offline: the waiter's screens open without network", () => {
  test("mesas and any mesa open from the copy, and the entry goes to the waiter's screen", async ({ page, context }) => {
    await page.goto("/mozo");
    await page.evaluate(() => navigator.serviceWorker.ready);
    // The first visit is not controlled by the service worker; the second one stores the copy.
    await page.reload();
    await expect.poll(() => page.evaluate(async () => (await caches.match("/mozo")) !== undefined), { timeout: 15_000 }).toBe(true);

    await context.setOffline(true);
    for (const ruta of ["/mozo", "/mozo/mesa/cualquiera", "/"]) {
      await page.goto(ruta);
      await expect(page.getByText(copy.conexion.sinConexion)).toBeVisible();
    }
    await expect(page).toHaveURL(/\/mozo$/);
  });

  test("a diner's device has no copy: the entry does not go to the waiter's screen", async ({ page, context }) => {
    await page.goto("/");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await context.setOffline(true);
    await expect(page.goto("/")).rejects.toThrow();
  });
});
