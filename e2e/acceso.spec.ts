import { expect, test, type Page } from "@playwright/test";
import { findBar } from "../bars";

const { copy } = findBar(process.env.BAR_ID ?? "la-cautiva")!;

/**
 * The panel navigation. Below `md` the sidebar is replaced by a bottom bar and the tabs that do not fit
 * live in the "Más" sheet: open it first, so the same link assertions hold on desktop and on the phone.
 */
async function navegacionDelPanel(page: Page) {
  const mas = page.getByRole("button", { name: copy.panel.mas.etiqueta });
  if (await mas.isVisible()) {
    // A click before hydration does nothing: retry until the sheet is open.
    await expect(async () => {
      if ((await mas.getAttribute("aria-expanded")) !== "true") await mas.click();
      await expect(page.getByRole("dialog", { name: copy.panel.mas.titulo })).toBeVisible({ timeout: 1000 });
    }).toPass();
  }
  return page.getByRole("navigation", { name: copy.panel.titulo });
}

// S2: the sign-in page. In CI e2e there is no Clerk key, so it renders the branded
// notice instead of the Clerk widget; the real flow (Google / email code) needs Clerk.
test("S2: /ingresar renders the branded sign-in page", async ({ page }) => {
  const response = await page.goto("/ingresar");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: copy.acceso.ingresar.titulo })).toBeVisible();
  await expect(page.getByText(copy.acceso.ingresar.sinConfigurar)).toBeVisible();
});

// Without Clerk keys (CI e2e mode) the staff entries keep their previous behaviour.
test("S1: without Clerk the staff entries are not redirected", async ({ page }) => {
  for (const ruta of ["/mozo", "/cocina", "/panel"]) {
    const response = await page.goto(ruta);
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(new RegExp(`${ruta}$`));
  }
});

test("S8: panel nav lists Usuarios and Roles as available items", async ({ page }) => {
  await page.goto("/panel");
  const nav = await navegacionDelPanel(page);
  await expect(nav.getByRole("link", { name: "Usuarios" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Roles" })).toBeVisible();
});

test("S1: the staff users screen shows 'sin acceso' instead of crashing when there is no session", async ({ page }) => {
  await page.goto("/panel/usuarios");
  await expect(page.getByRole("heading", { name: copy.acceso.sinAcceso.titulo })).toBeVisible();
});

// S7: "Mi cuenta" signed out invites to sign in (no Clerk in CI e2e, so there is never a session).
test("S7: /cuenta signed out invites to sign in", async ({ page }) => {
  const response = await page.goto("/cuenta");
  expect(response?.status()).toBe(200);
  const { sinSesion } = copy.cuenta;
  await expect(page.getByRole("heading", { name: sinSesion.titulo })).toBeVisible();
  await page.getByRole("link", { name: sinSesion.accion }).click();
  await expect(page).toHaveURL(/\/ingresar$/);
});

// T5: the landing route does not break without Clerk.
test("T5: /continuar without Clerk shows the notice and a way home", async ({ page }) => {
  const response = await page.goto("/continuar");
  expect(response?.status()).toBe(200);
  await expect(page.getByText(copy.acceso.ingresar.sinConfigurar)).toBeVisible();
});

test("S4: panel nav lists Auditoría and the screen shows 'sin acceso' without a session", async ({ page }) => {
  await page.goto("/panel");
  const nav = await navegacionDelPanel(page);
  await expect(nav.getByRole("link", { name: copy.auditoria.titulo })).toBeVisible();
  await page.goto("/panel/auditoria");
  await expect(page.getByRole("heading", { name: copy.acceso.sinAcceso.titulo })).toBeVisible();
});

test("carta-admin: panel nav lists Carta and the screen shows 'sin acceso' without a session", async ({ page }) => {
  await page.goto("/panel");
  const nav = await navegacionDelPanel(page);
  await expect(nav.getByRole("link", { name: copy.carta.titulo, exact: true })).toBeVisible();
  await page.goto("/panel/carta");
  await expect(page.getByRole("heading", { name: copy.acceso.sinAcceso.titulo })).toBeVisible();
});

test("carta-publica S5: panel nav lists 'QR de la carta' and the screen shows 'sin acceso' without a session", async ({ page }) => {
  await page.goto("/panel");
  const nav = await navegacionDelPanel(page);
  await expect(nav.getByRole("link", { name: copy.qr.titulo })).toBeVisible();
  await page.goto("/panel/qr");
  await expect(page.getByRole("heading", { name: copy.acceso.sinAcceso.titulo })).toBeVisible();
});
