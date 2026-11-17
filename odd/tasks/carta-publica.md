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
- [ ] T1 — S6, S7, S8, S10, S13, S15: public read API. `publicQuery` functions for the carta (active categories/products, sold-out flag, photo URL) and the plato (variants), plus a server price function in `convex/_lib/` that pedidos-core will reuse; register them in `PUBLIC_LEVEL`; convex tests. Route: inline. Commit: —
- [ ] T2 — S1, S2, S3, S8, S9, S11, S12, S13, S14, S15: Carta screen (`/carta`, quick jump by category) and Plato screen (variants, server-computed final price, sold-out not selectable), offline message with retry. Route: inline. Commit: —
- [ ] T3 — S4: Hoy screen with vianda/promos/show sections in empty state. Route: inline. Commit: —
- [ ] T4 — S5: `/panel/qr` printable QR of the public carta URL. Risk: item 5 (new dependency) → own commit. Route: inline. Commit: —
- [ ] T5 — S1–S15: docs, e2e and verification record. Route: inline. Commit: —

## Log
- L1 (user, verbatim): "arranca con la feature carta-publica"
- L2 (user decisions): branch base "Primero push+merge carta-admin"; Hoy "Pantalla Hoy con estado vacío"; QR "Página en el panel con QR imprimible".
- L3 (parent decision): R3 has no order pricing yet (pedidos-core does not exist), so T1 creates the shared server price function (base price + selected options' `precioAdicional`) that pedidos-core must reuse; the Plato screen asks the server for the final price of the current selection.
- L4 (evidence): `git push` of `feature/carta-admin` timed out at 30 s (remote reachable via `ls-remote`); not retried automatically.
- L5 (user, verbatim): "dale de nuevo con el push mandale"
- L6 (evidence): the hang was a hidden HTTPS credential prompt; pushed with the `gh` credential helper for that command only (`971c1dc`). PR #3 CI `checks` passed; the Vercel deployment fails on PR #2, PR #3 and `main` alike with "Vercel build environment detected but no Convex deployment configuration found" (`CONVEX_DEPLOY_KEY` unset in Vercel) — pre-existing environment config, not code. PR #3 merged as `e916141`; `feature/carta-publica` branched from it.
