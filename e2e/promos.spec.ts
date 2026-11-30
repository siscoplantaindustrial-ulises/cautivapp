import { expect, test } from "@playwright/test";
import { findBar } from "../bars";

const { copy } = findBar(process.env.BAR_ID ?? "la-cautiva")!;

// promos S1: without a session (CI e2e has no Clerk and an unreachable backend) the panel route renders and
// shows "sin acceso" instead of crashing; the form and the list need `promos.manage` and a live backend.
test("promos: /panel/promos renders and shows 'sin acceso' without a session", async ({ page }) => {
  const response = await page.goto("/panel/promos");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: copy.acceso.sinAcceso.titulo })).toBeVisible();
  await expect(page.getByText(copy.promosPanel.sinAcceso)).toBeVisible();
});

test("promos: the panel nav lists Promos as an available item", async ({ page }) => {
  await page.goto("/panel");
  const mas = page.getByRole("button", { name: copy.panel.mas.etiqueta });
  if (await mas.isVisible()) {
    await expect(async () => {
      if ((await mas.getAttribute("aria-expanded")) !== "true") await mas.click();
      await expect(page.getByRole("dialog", { name: copy.panel.mas.titulo })).toBeVisible({ timeout: 1000 });
    }).toPass();
  }
  await expect(page.getByRole("navigation", { name: copy.panel.titulo }).getByRole("link", { name: "Promos" })).toBeVisible();
});
