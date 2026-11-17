import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);

/**
 * E2E against a production build (docs/entornos.md), on a phone and a desktop.
 * The Convex URL points to a closed local port on purpose: staff screens must
 * show the "sin conexión" banner, diner screens must still render.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "on-first-retry",
  },
  projects: [
    { name: "celular", use: { ...devices["Pixel 7"] } },
    { name: "escritorio", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    env: {
      BAR_ID: process.env.BAR_ID ?? "la-cautiva",
      APP_ENV: "development",
      // CI e2e mode (odd/tasks/project-scaffold.md L6): no Clerk keys, even if .env.local has them.
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "",
      CLERK_SECRET_KEY: "",
      NEXT_PUBLIC_CONVEX_URL: process.env.E2E_CONVEX_URL ?? "http://127.0.0.1:9",
    },
  },
});
