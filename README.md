# Cautivapp

Multi-screen web app (PWA) for a restaurant: digital menu for diners plus staff views for waiters, kitchen and admin. Built with Next.js, Convex and Clerk. Branding is per establishment and lives in `bars/`.

## Local setup

Requires Node 24 and npm. Full details in [docs/entornos.md](docs/entornos.md), which lists every environment variable (`.env.example` is the template).

1. `npm install`
2. `npx convex dev` creates or links a Convex deployment and writes `.env.local`
   (no account: `CONVEX_AGENT_MODE=anonymous npx convex dev`).
3. Create a Clerk development app, enable its Convex integration and set the issuer:
   `npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<instance>.clerk.accounts.dev`
4. `npm run dev`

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

## Docs

Product, design, decisions and specs are in [docs/](docs/). When something goes wrong in production, use the troubleshooting manual (Spanish): [docs/solucion-de-problemas.md](docs/solucion-de-problemas.md).
To learn how to use the app (Spanish usage guide for diners, waiters, kitchen and owner): [docs/guia-de-uso.md](docs/guia-de-uso.md).
