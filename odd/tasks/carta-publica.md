# Feature: carta-publica
Source spec: `docs/features/carta-publica.md` (Etapa 2 · Riesgo: bajo). Depends on carta-admin.
Branch: `feature/carta-publica`, from `main` after carta-admin (PR #3) is merged.
Read everything until `## Log` before working.

## Specs
- S1 (§1): "Que cualquiera vea la carta desde el celular, sin cuenta y sin fotos."
- S2 (§2): "Pantalla Carta con salto rápido por categoría."
- S3 (§2): "Pantalla Plato con variantes y precio final según lo elegido."
- S4 (§2): "Pantalla Hoy: vianda del día, promos vigentes, próximo show si está cargado." — per L2: the screen and its sections exist with an empty state; the viandas/promos/shows features fill them later.
- S5 (§2): "QR general del bar que abre la carta." — per L2: a panel page that renders a printable QR of the public `/carta` URL.
- S6 (§4, RF1): "Lectura sin cuenta."
- S7 (§4, RF2): "Actualización en vivo al cambiar la carta."
- S8 (§5, R1): "Productos inactivos no aparecen; agotados aparecen marcados y no se pueden elegir."
- S9 (§5, R2): "Sin foto, la tarjeta del producto queda completa: sin huecos ni imágenes de relleno."
- S10 (§5, R3): "El precio mostrado se calcula en el servidor con las mismas funciones que el pedido."
- S11 (§9): "Sin conexión: mensaje claro y reintento."
- S12 (§10): "Reglas con test; se lee bien en un celular chico de día y de noche."
- S13 (§11): "Producto agotado no se puede seleccionar."
- S14 (§11): "Cambio de precio aparece sin recargar."
- S15 (§11): "Formato de precio argentino ($ 12.500)."
- Out of scope (§3): "Carrito (take-away). Fotos (cuando existan, se muestran)."

## Tasks
- [x] T1 — S6, S7, S8, S10, S13, S15: public read API. `publicQuery` functions for the carta (active categories/products, sold-out flag, photo URL) and the plato (variants), plus a server price function in `convex/_lib/` that pedidos-core will reuse; register them in `PUBLIC_LEVEL`; convex tests. Route: inline. Commit: 8affac8
- [x] T2 — S1, S2, S3, S8, S9, S11, S12, S13, S14, S15: Carta screen (`/carta`, quick jump by category) and Plato screen (variants, server-computed final price, sold-out not selectable), offline message with retry. Route: inline. Commit: 6ac9ae8
- [x] T3 — S4: Hoy screen with vianda/promos/show sections in empty state. Route: inline. Commit: 3694358
- [x] T4 — S5: `/panel/qr` printable QR of the public carta URL. Risk: item 5 (new dependency) → own commit. Route: gentle-ai-worker (context backstop) + gentle-ai-verify. Commit: f8f4ffe
- [x] T5 — S1–S15: docs, e2e and verification record. Route: inline. Commit: the `docs(carta-publica): record implementation…` commit (a commit cannot name its own hash)

## Log
- L1 (user, verbatim): "arranca con la feature carta-publica"
- L2 (user decisions): branch base "Primero push+merge carta-admin"; Hoy "Pantalla Hoy con estado vacío"; QR "Página en el panel con QR imprimible".
- L3 (parent decision): R3 has no order pricing yet (pedidos-core does not exist), so T1 creates the shared server price function (base price + selected options' `precioAdicional`) that pedidos-core must reuse; the Plato screen asks the server for the final price of the current selection.
- L4 (evidence): `git push` of `feature/carta-admin` timed out at 30 s (remote reachable via `ls-remote`); not retried automatically.
- L5 (user, verbatim): "dale de nuevo con el push mandale"
- L6 (evidence): the hang was a hidden HTTPS credential prompt; pushed with the `gh` credential helper for that command only (`971c1dc`). PR #3 CI `checks` passed; the Vercel deployment fails on PR #2, PR #3 and `main` alike with "Vercel build environment detected but no Convex deployment configuration found" (`CONVEX_DEPLOY_KEY` unset in Vercel) — pre-existing environment config, not code. PR #3 merged as `e916141`; `feature/carta-publica` branched from it.
- L7 (evidence): T1 RED observed (modules missing), then GREEN: full suite 505/505, lint and `tsc --noEmit` clean. `calcularPrecio` treats an `obligatorio` group as needing at least one option even with `minimo` 0 (the admin stores both independently). `wrapper-coverage.test.ts` now counts only `customers:` entries of `PUBLIC_LEVEL`. Slice boundary: slice 1 = T1 (`8affac8`, ~414 lines); T2 onward start slice 2.
- L8 (evidence): T2 RED observed for `lib/carta/seleccion.test.ts` (module missing) and the malformed plato id (validator error), then GREEN: suite 511/511, lint, `tsc`, `next build` and Playwright 52/52 (new `e2e/carta-publica.spec.ts` for S11 on `/carta` and `/carta/un-plato`; written after the screens, so no RED observed for it). `plato` now takes the URL id as a string and normalizes it. `/carta/[id]` exports `instant = false`: with `cacheComponents` the diner nav's `usePathname` blocks prerendering a dynamic route. The staff `ConnectionBanner` now uses the extracted `useAvisoConexion` hook (shared code; `e2e/conexion.spec.ts` still passes). Pre-existing, unrelated: `tsc -p convex` reports 2 `ModuleMap` type errors in `wrapper-coverage.test.ts` and `audit.test.ts` on `main` too. Slice 2 = T2 (`6ac9ae8`, ~600 lines, over the ~400 target: screens, copy and e2e of one behavior kept together).
- L9 (evidence): T3 RED was a build failure (the old page still used the removed `vacio.hoy` copy), not an assertion failure. GREEN: lint, `tsc`, suite 511/511, `next build`, Playwright 54/54 (new S4 test in `e2e/entradas.spec.ts` replaces the old `vacio.hoy` check). The próximo show section is not rendered ("si está cargado"; no data source yet). Commit: `3694358`. Slice 3 = T3.
- L10 (parent decision): `/panel/qr` uses `products.read`, like `/panel/carta` (whoever sees the carta can print its QR); the cook nav expectation in `lib/acceso/nav.test.ts` gains that item.
- L11 (evidence): T4 by gentle-ai-worker. RED: `lib/qr.test.ts` failed with the module missing. GREEN: vitest 515/515, lint, `tsc`, build, Playwright 56/56. `e2e/acceso.spec.ts` carta-admin link lookup now uses `exact: true`, because "QR de la carta" also matches "Carta". gentle-ai-verify (Risk: item 5) passed S5: no install scripts, no version bumps, transitive deps of the `qrcode` CLI (`yargs`, `pngjs`) unused but harmless. Its advisory on light text in the printed card under the night theme was fixed: the printed card is forced to dark-on-light. Recheck: 515/515, lint, build, 56/56. Commit `f8f4ffe`, slice 4 (own commit, risk item 5).
- L12 (evidence): T5 added §15 Implementación to `docs/features/carta-publica.md`. Coverage per spec:
  - S2, S3, S4, S5, S6, S8, S9 (server side), S10, S11, S13 and S15 (via `formatearPesos`, already tested) are covered by automated tests.
  - S7 and S14 are covered by the server reading the current price on every query plus `useQuery` subscriptions. No e2e runs against a live backend: e2e has no Convex seeding.
  - Not verified, pending a manual check with real data on a phone:
    - S1: "desde el celular" with real data.
    - S12: "se lee bien en un celular chico de día y de noche".
    - The S9 visual card without a photo.
    - S14 live, observed with a price edit in another tab.
    - That the printed QR scans.
- L13 (user, verbatim): "se rompio algo xd" (screenshot: "Could not find public function for 'cartaPublica:carta'").
- L14 (evidence): only `next dev` was running; `npx convex dev` refused to push because its `tsc` typecheck failed on the 2 pre-existing `ModuleMap` errors (`convex/_lib/wrapper-coverage.test.ts:18`, `convex/audit.test.ts:358`). Fixed by typing `import.meta.glob<Record<string, unknown>>` in both (`9359355`); `tsc -p convex` clean, those 35 tests pass, lint and root `tsc` clean. Correction of L8: those errors do block `convex dev` by default.
- L15 (user, verbatim): "quiero dejar por defecto el tema de noche" → chose "Siempre noche". Automatic clima removed (`lib/clima.ts`, its tests, `ClimaAuto`, inline script, `BarTheme.horario`); `<html data-clima="noche">` fixed; project-scaffold RF3/R2, `docs/diseno.md` and ADR-005 updated. RED: new `e2e/clima.spec.ts` received "dia" at 12:00.
- L16 (user, verbatim): "las tarjetas se ven muy grandes en celular, lo que hace que de una sensacion de que esta todo apretado, el resto esta bien" → smaller Hoy section type and padding on phones.
- L17 (user, verbatim): "estas repitiendo la cautiva dos veces, arriba a la izquierda, y en el hero. queda mal, dejamos el mas grande y subimos el contenido un poco mas para arriba" → diner header hidden only on `/` (`SinEncabezadoEnHoy`); RED: header logo link count 1 on `/`.
- L18 (user, verbatim): "si la pantalla se hace mas grande queda vacio el resto de la pantalla, el contenido se tiene que ir ajustando en tamaño y centrado para que quede siempre prolijo" → Hoy is one vertically centered block with dvh-based `clamp` sizes; `Logotipo` gains `tamano="hero"`. RED: logo font size equal at 360×640 and 412×915. GREEN: lint, `tsc`, vitest 507/507, build, Playwright 60/60; screenshots at 360×640 and 412×915 checked.
- L19 (user, verbatim): "mete todo dentro del mismo commit y push + merge".
