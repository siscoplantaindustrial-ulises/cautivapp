import { expect, test } from "@playwright/test";
import { findBar } from "../bars";

const { bar } = findBar(process.env.BAR_ID ?? "la-cautiva")!;

test.describe("RF2: installable PWA", () => {
  test("serves a manifest with the bar's name and loadable icons", async ({ request }) => {
    const res = await request.get("/manifest.webmanifest");
    expect(res.ok()).toBe(true);
    const manifest = await res.json();
    expect(manifest).toMatchObject({ name: bar.nombre, display: "standalone", start_url: "/" });
    expect(manifest.icons.map((i: { purpose: string }) => i.purpose)).toEqual(["any", "any", "maskable"]);
    for (const icon of manifest.icons as Array<{ src: string; sizes: string }>) {
      const img = await request.get(icon.src);
      expect(img.headers()["content-type"], icon.src).toBe("image/png");
    }
  });

  test("links the manifest and apple touch icon from the page", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
  });

  test("registers the assets-only service worker", async ({ page }) => {
    await page.goto("/");
    const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
    expect(scope).toMatch(/\/$/);
  });
});
