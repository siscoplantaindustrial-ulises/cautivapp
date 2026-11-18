import { expect, test } from "@playwright/test";
import { findBar } from "../bars";

const { copy } = findBar(process.env.BAR_ID ?? "la-cautiva")!;
const t = copy.comensal.carta;

// e2e points NEXT_PUBLIC_CONVEX_URL at a closed port unless E2E_CONVEX_URL is set.
test.skip(!!process.env.E2E_CONVEX_URL, "needs the backend to be unreachable");

test.describe("S11: without connection the carta shows a clear message and a retry", () => {
  for (const ruta of ["/carta", "/carta/un-plato"]) {
    test(`${ruta}`, async ({ page }) => {
      await page.goto(ruta);
      const alerta = page.getByRole("alert").filter({ hasText: t.sinConexion.titulo });
      await expect(alerta).toBeVisible({ timeout: 15_000 });
      await expect(alerta.getByText(t.sinConexion.texto)).toBeVisible();

      const recarga = page.waitForEvent("load");
      await alerta.getByRole("button", { name: t.sinConexion.reintentar }).click();
      await recarga;
      await expect(page.getByRole("alert").filter({ hasText: t.sinConexion.titulo })).toBeVisible({ timeout: 15_000 });
    });
  }
});
