# cautivapp

Multi-screen web app (PWA) for a restaurant: digital menu for diners plus staff views for waiters, kitchen and admin. Built with Next.js, Convex and Clerk. Branding is per establishment and lives in `bars/`.

## Local setup

Requires Node 24 and npm. Full details in [docs/entornos.md](docs/entornos.md), which lists every environment variable (`.env.example` is the template).

1. `npm install`
2. `npx convex dev` creates or links a Convex deployment and writes `.env.local`
   (no account: `CONVEX_AGENT_MODE=anonymous npx convex dev`).
3. Create a Clerk development app, enable its Convex integration and set the issuer:
   `npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<instance>.clerk.accounts.dev`
4. Set `BAR_ID` in `.env.local` (for example `BAR_ID=la-cautiva`).
5. `npm run dev`

Environment variables are validated on startup; a missing or invalid one stops `dev`, `build` and `start` with a message naming it.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build / server |
| `npm run lint` | ESLint |
| `npm run typecheck` | `next typegen` + strict `tsc` (needs `BAR_ID` and `NEXT_PUBLIC_CONVEX_URL`) |
| `npm test` | Vitest, including `convex-test` |
| `npm run test:e2e` | Playwright on a production build, phone and desktop (first run: `npx playwright install chromium`) |

## Adding a bar

1. Create `bars/<bar-id>/` with `bar.ts` (identity), `theme.ts` (day/night palettes), `copy.ts` (texts), an `index.ts` exporting the bar, and its logo.
2. Register it in `bars/index.ts`.
3. Run with `BAR_ID=<bar-id>`.

No component may hard-code the bar's name, colors or texts; tests enforce it (brand literals, theme contrast).

## Docs

Product, design, decisions and specs are in [docs/](docs/). When something goes wrong in production, use the troubleshooting manual (Spanish): [docs/solucion-de-problemas.md](docs/solucion-de-problemas.md).
