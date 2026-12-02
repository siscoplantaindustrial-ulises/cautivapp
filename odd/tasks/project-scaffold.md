# Feature: project-scaffold (La Cautiva)

Source spec: `docs/features/project-scaffold.md` + `docs/decisiones/ADR-005-scaffold.md`, `ADR-002-stack.md`, `docs/diseno.md`, `docs/entornos.md`.
Branch: `feature/project-scaffold`. Read everything until `## Log`.

## Specs

- S1 (spec §2): "Next.js (App Router), TypeScript estricto, Tailwind, Convex y Clerk conectados."
- S2 (spec §2, RF2): "PWA instalable: manifest, íconos, service worker solo para assets (sin modo offline)." / "La app se instala en Android y en iOS."
- S3 (spec §2, R1): "Marca por establecimiento en `bars/<bar>/` (`bar.ts`, `theme.ts`, `copy.ts`, logo), elegida por `BAR_ID`." / "Ningún componente usa colores, nombres ni textos del bar escritos a mano."
- S4 (spec §2): "Tokens de `docs/diseno.md` como tema de Tailwind; tipografías Archivo y Alegreya autoalojadas."
- S5 (spec §2, RF3, R2, §8; rewritten by L15): "Clima día/noche automático por horario del tenant." / "El clima cambia solo a la hora configurada (noche desde las 19:00, día desde las 07:00). No hay selector manual." / "El clima se calcula con la zona horaria del tenant, no la del dispositivo." / "Clima: `dia` ↔ `noche`, siempre automático."
- S6 (spec §2, RF1): "Entradas con layout propio: comensal (`/`), `/mozo`, `/cocina`, `/panel`." / "Las cuatro entradas cargan con su layout y navegación vacíos."
- S7 (spec §2): "CI con lint, typecheck, Vitest, convex-test y Playwright." + "Entornos de desarrollo, staging y producción."
- S8 (spec §2, RF4): "Indicador global de \"sin conexión\" para el personal." / "Mozo, cocina y panel muestran un aviso visible al perder conexión con el backend."
- S9 (spec §6): "`BAR_ID` inexistente impide arrancar con un error que nombra el bar faltante." / "Los pares de color texto/fondo del tema superan 4,5:1." / "Variables de entorno requeridas validadas al iniciar."
- S10 (spec §9): "Página de error y de \"no encontrado\" con la marca del bar y sin detalles internos."
- S11 (spec §11, tests): "Build con `BAR_ID` inválido falla con mensaje claro." / "Test de contraste sobre todos los pares del tema." / "Con reloj del dispositivo en otra zona, el clima responde a la del tenant." / "Búsqueda en el código de literales de marca (test que falla si aparece \"La Cautiva\" fuera de `bars/`)."
- S12 (user, L1): "quiero que sea bonita, que se sienta el olor a locro desde la app." — visual direction from `docs/inspo` + `docs/diseno.md` (papel/quebracho/ámbar, guarda pampa as informative ornament).

Out of scope (spec §3): "Pantallas con contenido real. Modo offline."

## Tasks

- [x] T1 — S1, S7: Next.js + TS strict + Tailwind v4 + ESLint + Vitest base, npm scripts. Route: inline. Commit: bceeab9
- [x] T2 — S3, S9, S11: `bars/` registry, `lib/env.ts` validated from `next.config.ts`, contrast + brand-literal tests. Route: inline. Commit: 5aa6875
- [x] T3 — S4, S5, S12: CSS-var theme, semantic Tailwind tokens (default palette removed), fonts, `lib/clima.ts` + pre-paint script + toggle. Route: inline. Commit: 2196601
- [x] T4 — S6, S10, S12: four entries with own layouts, comensal bottom bar, guarda pampa SVG, branded error/not-found. Route: inline. Commit: 35731c6
- [x] T5 — S1, S8: Convex + Clerk providers, `convex/health.ts`, `auth.config.ts`, `ConnectionBanner` for staff. Route: inline. Commit: cef9d1b
- [x] T6 — S2: manifest, generated icons, `public/sw.js` assets-only + registration. Route: inline. Commit: 01fc107
- [x] T7 — S7, S11: Playwright e2e (mobile + desktop), `.github/workflows/ci.yml`, README. Route: gentle-ai-worker. Commit: facc80a
- [x] T8 — Verify (Risk item 5: dependencies/CI). Route: gentle-ai-verify. Commit: 5df0d3d (advisory fix)

## Log

- L1 (user, verbatim): "estoy armando una app completa para un bodegon, desde carta digital hasta manejo de stock interno, el lugar se llama la cautiva. en la carpeta docs esta toda la informacion que puedas necesitar y una carpeta inspo para que tomes en cuenta para el diseño, quiero que sea bonita, que se sienta el olor a locro desde la app. empeza a laburar con project-scaffold."
- L2 (evidence): repo had no git; initialized with `main` and branch `feature/project-scaffold`. Package manager npm (docs/entornos.md). Latest registry versions at start: next 16.4.6, react 19.3.1, tailwindcss 4.3.5, convex 1.50.0, @clerk/nextjs 7.10.1, vitest 5.1.0, @playwright/test 1.65.1, typescript 7.0.2.
- L3 (assumptions): timezone `America/Argentina/Buenos_Aires` (not in docs); no slogan/address in docs, so copy stays generic; logo pending → typographic logotype (spec §14).
- L4 (decision): added `ornament` token (punzó, graphic-only, ≥3:1) to theme and docs/diseno.md for the guarda pampa.
- L5 (evidence): `npm run typecheck` (needs env, runs `next typegen`), `eslint` clean, Vitest 55/55 incl. convex-test, `next build` OK (15 static routes). Convex push to local anonymous deployment fails without `CLERK_JWT_ISSUER_DOMAIN`, as docs/entornos.md specifies; codegen succeeded.
- L6 (decision): ConvexReactClient at module scope (Cache Components forbids randomness during prerender). Without Clerk key and outside `next dev`, Convex runs unauthenticated (CI e2e only; staging/prod require keys).
- L7 (evidence): e2e 34/34 (celular + escritorio); invalid BAR_ID build exits 1 with `BAR_ID: no existe el bar "no-existe" ...`; Vitest 55/55; eslint clean; typecheck OK.
- L8 (blocker): `.env.example` blocked by the Gentle AI safety policy (`.env*` sensitive path) for both parent and worker; variables stay documented in README.md and docs/entornos.md. Needs a human to create the file if wanted.
- L9 (fix): brand-literal test caught a code comment naming the bar in components/logotipo.tsx; comment reworded. Staff headers now use a one-line logotype.
- L10 (evidence): gentle-ai-verify: S1–S11 pass (S1/S7 live Clerk/Convex/Vercel/GitHub Environments not verifiable locally), S12 subjective. Advisory 3 fixed: sw.js stale-while-revalidate for unhashed icons/manifest (CACHE assets-v2), pwa e2e 6/6.
- L11 (review): native assess `unassessable` (all work committed, no base: root branch); no native review started. Open: user decides whether to run one per work-unit commit.

- L12 (user, verbatim): "queres acceder a chrome y haces la confi del punto 2 por mi? te dejo todo logeado" — no browser tool; done by CLI. User chose private GitHub repo, personal Vercel account; declined native review in the consent dialog and pushed manually (RDD gate blocks agent delivery).
- L13 (evidence): GitHub `ulisao/cautivapp` (private) with Environments staging/production + vars; Convex project `cautivapp` (dev hidden-elk-811, staging sleek-warbler-625, prod adorable-dogfish-541) with CLERK_JWT_ISSUER_DOMAIN; dev functions pushed; Vercel project linked to GitHub with BAR_ID/APP_ENV/NEXT_PUBLIC_CONVEX_URL/NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY; `vercel.json` runs `convex deploy` before build. Pending human: CLERK_SECRET_KEY, CONVEX_DEPLOY_KEY, Clerk production instance, account ownership transfer to bar owner (docs/entornos.md).
- L14 (delivery): branch holds 2854 authored lines in 15 work-unit commits; deliver as one PR `feature/project-scaffold` → `main` reviewed commit by commit (each commit is a self-contained unit), or split with chained-pr if the reviewer prefers. User's decision.
- L15 (user, verbatim): "vamos a quitar esto [selector Según la hora / Día / Noche] y que quede automatico por defecto, no me gusta como queda eso ahi arriba, a partir de las 19hs se pone el tema \"noche\" hasta las 7am que vuelve el de \"dia\"" — S5 rewritten; selector removed; spec RF3, ADR-005 and diseno.md updated.

