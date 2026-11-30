# promos

Automatic promotions by weekday, time window and product. The server evaluates them with a pure engine when an item is loaded at a table (mesa channel only), stores the applied promo on the item, and the owner manages them from `/panel/promos`.
Branch `feature/promos` from main 51eee82 (reservas landed through PR #44). Product spec: `docs/features/promos.md`. Owner decisions: L2. Agent decisions: L3.

## Specs

- S1. Goal and promo fields. Objetivo: "Promociones automáticas por día, horario y producto, calculadas en el servidor." Alcance: "Promo: nombre, tipo (porcentaje, monto, 2x1), valor, alcance (producto, categoría, cuenta), vigencia, días, horario, canales, acumulable, límite de usos." Fields changed by L2: no `acumulable` (S3), channel always mesa (S5). RF1: "CRUD de promos en el panel." Permisos: "`promos.manage`."
- S2. Engine and time window. R1: "El motor corre en el servidor y es una función pura testeable." R3: "Se evalúa con el horario del bar al momento de cargar el ítem." Escenario: "Promo de martes 20 a 23 h aplicada a las 22:59 y no a las 23:01."
- S3. No stacking between promos. R2: "Una promo no acumulable no se combina con otra; si hay varias aplicables, gana la de mayor beneficio para el cliente." Owner (L2): "Nunca se acumulan: siempre gana la mayor". Escenario: "Dos promos no acumulables → gana la mayor."
- S4. Promo plus staff discount. Owner (L2): "Se acumulan: primero la promo y el descuento va sobre el precio con promo". This is the answer to the spec's open decision, "Si las promos se acumulan entre sí y con descuentos puntuales (por defecto, no)".
- S5. Channel. Owner (L2): "Mesa (pedido del comensal y comanda del mozo)". Take-away and viandas never get promos.
- S6. 2x1. Owner (L2): "Mismo producto: de cada 2 unidades, 1 gratis".
- S7. Scope "cuenta". Owner (L2): "Se aplica a cada ítem que se carga dentro de la franja, como las demás".
- S8. Usage limit. Owner (L2): "Unidades bonificadas en toda la vigencia; al llegar al tope deja de aplicar".
- S9. Stored result and expiry. R4: "Una promo vencida no altera pedidos donde ya se aplicó." RF2: "Ver qué promo se aplicó en cada ítem."
- S10. Anfitrión. R5: "Ítems del anfitrión bonificados no reciben promos. El beneficio del anfitrión ya existe (reservas, descuento del 100 % por ítem con `origen: anfitrion`)."
- S11. Validation, states and errors. Validaciones: "Vigencia coherente; porcentaje 1–100." Estados (rewritten by L10): saving a new promo activates it at once. Owner (L10): "una vez que se le da guardar quiero que se active automaticamente, no me sirve meter un paso mas para activarlas". Resulting flow: `activa` → `pausada` ↔ `activa`; `activa` → `vencida`. Editing keeps the current state (L11a). Superseded: "`borrador` → `activa` → `pausada` ↔ `activa`; `activa` → `vencida`." Errores: "Promos en conflicto mal configuradas: aviso al guardar." Riesgos: "Configuración errónea que regala producto: vista previa al guardar."
- S12. What the diner sees. Owner (L2): "Promos vigentes en la sección de Hoy, que ya existe vacía". The diner sees nothing else: no Promos screen, no label in the carta, and no per-item promo in the diner's bill. Existing Hoy copy: "Hoy no hay promos cargadas."
- S14. Deleting a promo (L10). Owner: "no se pueden borrar las promos, no esta esa opcion". A promo can be deleted from the panel in any state. After that it disappears from the panel and from Hoy and never applies again. Items that already have it keep their snapshot (R4), and the deletion is audited (L11b).
- S13. Out of scope: "Cupones de código público." Take-away, viandas, a separate diner Promos screen, and promo labels in the carta (L2).

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 | S1-S4, S6-S8, S10, S11 | Backend core: `promos` schema; a pure engine (`convex/_lib/promos.ts`) that picks the winning promo per item in the bar's time zone (percent, amount, 2x1, scopes producto/categoría/cuenta, days, window, validity, usage limit); CRUD and state mutations behind `promos.manage` with validation, a conflict warning and a save preview; automatic `vencida`. ADR-013. gentle-ai-worker. Risk: item 6 (wrong money with no visible error) | T1 commit (verified, L5) |
| T2 | S2-S10 | Apply at load: diner orders and waiter comandas in the mesa channel evaluate the engine when an item is created; store a promo snapshot on the item; count usage atomically; discounts apply on the promo price; anfitrión items lose the promo; bill, payment by items and receipt totals stay consistent. gentle-ai-worker. Risk: item 3 (shared cuenta and descuentos totals), item 4 (usage counter) | 35e2968 + F1 fix commit (verified, L6, L9) |
| T3 | S1, S9, S11 | Panel UI `/panel/promos`: list by state, create and edit form, save preview and conflict warning, state actions, nav enabled; staff see the applied promo per item in the waiter and panel bill (RF2). gentle-ai-worker | T3 commit (L7) |
| T4 | S12 | Diner Hoy: the promos section lists the active promos for today, with the existing empty state. gentle-ai-worker | T4 commit (L8) |
| T6 | S11, S14 | Owner feedback (L10): save activates, and promos can be deleted in any state. Backend, panel UI, Hoy, engine exclusion, audit, tests and ADR-013 together. gentle-ai-worker | T6 commit (L12) |
| T5 | S1-S14 | Docs close: feature spec to built behavior, modelo-datos, related features (descuentos-puntuales, cuenta-en-vivo, pago-por-items), features README status and SVG after the owner test. gentle-ai-worker |T5 close commit (L14) |

## Log

- L1. User request (30/11/2026): "ahorita vamos a laburar con la feat promos"
- L2. Owner decisions (gentle_ui form "Promos: decisiones del dueño", 30/11/2026):
  - Branch: "Espero a que mergees reservas y salgo desde main".
  - Two promos on one item: "Nunca se acumulan: siempre gana la mayor".
  - Promo plus staff discount: "Se acumulan: primero la promo y el descuento va sobre el precio con promo".
  - 2x1: "Mismo producto: de cada 2 unidades, 1 gratis".
  - Channels: "Mesa (pedido del comensal y comanda del mozo)".
  - Scope cuenta: "Se aplica a cada ítem que se carga dentro de la franja, como las demás".
  - Usage limit: "Unidades bonificadas en toda la vigencia; al llegar al tope deja de aplicar".
  - Diner view: "Promos vigentes en la sección de Hoy, que ya existe vacía".
  - Notes: "haceme el favor y mergea vos, asi arrancas desde main".
- L3. Agent decisions, which the owner can override:
  - (a) The `acumulable` field is dropped, because promos never stack (L2).
  - (b) "Mayor beneficio" means the biggest discount in money on that item.
  - (c) 2x1 pairs units of the same product inside one table session that were loaded while the promo applies. The second unit of each pair is free. Voiding a unit recomputes its pair.
  - (d) One free 2x1 unit or one discounted unit counts as one use toward the limit.
  - (e) Times use the bar's time zone from `configuracion`. The end of the window is inclusive to the minute: 20–23 h includes 22:59 and excludes 23:01.
  - (f) An item bonified for the anfitrión drops its promo and gives back its use.
- L4. Reservas landing: the chained PRs #40-#43 were merged into their intermediate bases, so main only had part 1/5. PR #44 (feature/reservas → main) failed the CI build: `/panel/reservas` read `Date.now()` during prerender, a bug from ac59b28. The fix is c405f56 (`useAhora`). CI checks passed, with Vercel's known failure. PR #44 was merged as 51eee82.
- L5. T1 done.
  - Writer decisions:
    - The window end is inclusive to the minute: 20–23 h applies 20:00:00–23:00:59.
    - A window can't cross midnight; a late-night promo is loaded as two promos.
    - A `vencida` promo can't be edited. Activating or resuming one whose validity ended returns CONFLICT.
    - A `pausada` promo past its validity stays `pausada`; the spec allows only `activa`→`vencida`.
    - Percentage rounding is per unit: 50 % of 3 × 1001 is 501 + 501 + 501.
    - Each active promo schedules its own `vencer` at the bar's midnight after its last validity day.
    - Audit actions: promos.create, update, activate, pause, resume, expire.
  - Evidence:
    - RED for the engine: no module. RED for audit: 22 failing tests.
    - `npx vitest run`: 146 files, 2366 tests passed. `npx tsc --noEmit` is clean.
  - Independent verify: S1–S4, S6–S8, S10 and S11 pass, with no blockers. Its five suggested tests were added.
  - `npx convex codegen` uploaded the functions to the dev deployment set up in the local env.
- L6. T2 written; independent verify pending.
  - Where promos apply: `convex/_lib/promosPedido.ts` (`aplicarPromosMesa`) runs from `comandas:enviar` and from `orders:agregarItems` when the order has a session. Writer's claim, not yet verified: "the diner cannot place a table order today", so there is no diner path to wire.
  - Snapshot: each item stores `orderItems.promo`, and `orderItems.promosDosPorUno` records the 2x1 promos that counted it.
  - Usage count: `usosUsados` is updated in the same mutation that creates, voids or cancels the item, or applies the anfitrión benefit. Voiding recomputes the 2x1 pairs.
  - Totals: the promo price is the base for staff and whole-bill discounts in the bill, payment by items, table and MP payments, `orders:obtener` and receipt lines. Mesa payments issue no receipt today. Staff bill items carry `promo` (RF2), and the diner's `mesas:cuenta` strips it (S12).
  - Evidence:
    - RED: 17 of 20 failing. GREEN: `npx vitest run` 147 files, 2386 tests passed; `npx tsc --noEmit` exits 0.
    - No existing test changed.
    - Parent spot check: promosMesa, cuenta and pagosMesaItems, 106 tests passed.
  - Open writer risks:
    - A paid item keeps its promo when the item is voided.
    - Voiding the anfitrión discount does not restore the promo.
    - A 2x1 recount refreshes the snapshot's name and value.
  - Independent verify (gentle-ai-verify) failed with a network error before any review. It was not retried.
- L7. T3 done.
  - Panel: `/panel/promos` is gated by `promos.manage`, groups promos by state, and has the create and edit form with product and category pickers. The form validates locally with `validarPromo`. Saving runs the preview first, and the `superpuesta`/`regala` warnings show in a non-blocking `role=alert`. Only the allowed state actions appear, and each card shows usage against the limit. The nav entry is enabled.
  - Copy: `promosPanel` in the bar copy.
  - RF2: the waiter's table view (`components/comandas/pantalla-mesa.tsx`) shows "Promo {nombre} −{monto}" through the `ticket-cuenta` and `cuenta-por-persona` labels. Diner views pass no label.
  - Limits:
    - The pickers need `products.read`. Without it, only cuenta-scoped promos can be created.
    - `cobrar-detalle.tsx` has no promo label.
    - No RED was observed for this UI; the tests were written alongside it, rendered with `renderToStaticMarkup` because there is no testing-library.
  - Evidence:
    - `npx vitest run`: 150 files, 2408 tests passed. `npx tsc --noEmit` exits 0.
    - The Playwright webServer build passed with `/panel/promos` static. `npx playwright test e2e/promos.spec.ts`: 4 passed.
    - Parent spot check: 22 tests passed, tsc=0.
- L8. T4 done.
  - Query: the public query `promosPublicas:vigentes` returns only `{nombre, tipo, valor, alcance, aplicaA[], horaDesde, horaHasta}`. It lists the promos that are `activa`, inside their validity and on today's weekday in the bar's time zone, and under their usage limit.
  - Writer decision: all of today's promos are listed, including ones whose window already ended, because the card shows the window.
  - Shared code: the helper `esDiaDePromo` was extracted, and `enFranja` was refactored with unchanged behavior. `PUBLIC_LEVEL` in `convex/_test/coverage.helper.ts` gained `promosPublicas:vigentes`.
  - UI: `components/promos/hoy-promos.tsx` shows the name, benefit ("20 % off", "$ 500 off", "2x1"), what it applies to, "de 20 a 23 h" and "solo en el salón".
  - Evidence:
    - No RED was observed; the query was written before its tests.
    - `npx vitest run`: 152 files, 2427 tests passed. `npx tsc --noEmit` exits 0.
    - Playwright webServer build OK. `npx playwright test e2e/entradas.spec.ts`: 18 passed, with the spec unchanged.
    - Parent spot check: 84 tests passed.
- L9. T2 independent verify, rerun after the owner chose "Sí, correlo de nuevo".
  - Passes S2–S10 and S12, with no blockers. It confirmed the writer's S5 claim: the four `orderItems` inserts are `comandas.ts:123`, `orders.ts:53/72` and `takeaway.ts:135`, and no diner mutation creates table items.
  - F1 (major): the 2x1 recount used the promo's current definition, which broke R4.
    - Fix: the recount only recomputes parity among the units loaded under that promo, using their snapshot values. It never adds a promo, never refreshes `nombre`/`valor`, and still runs when the promo is paused, expired or edited (ADR-013). 9 tests were added.
    - Evidence: RED 1 failed, 28 passed; GREEN 29 passed. `npx vitest run`: 152 files, 2436 tests passed. `npx tsc --noEmit` is clean. Parent spot check: 64 tests passed.
  - F2 and F3 were accepted and documented in ADR-013:
    - Items covered by a payment by items keep their promo (pre-existing).
    - Voiding the anfitrión discount does not restore the promo.
- L10. Owner feedback after the phone test (30/11/2026):
  - "1- no se pueden borrar las promos, no esta esa opcion"
  - "2- una vez que se le da guardar quiero que se active automaticamente, no me sirve meter un paso mas para activarlas"
- L11. Agent decisions on L10:
  - (a) `crear` stores the promo as `activa` and schedules its expiry. `actualizar` keeps the current state: a promo the owner paused stays paused. A legacy `borrador`, if any exists, becomes `activa` when saved.
  - (b) Delete is a soft delete. The promo is marked deleted, hidden from every list and from Hoy, ignored by the engine and by voids and recounts, and audited as `promos.delete`. This keeps item snapshots and usage history intact.
- L12. T6 done.
  - Save activates: `crear` stores `activa` and schedules `vencer`. `crear` now rejects a promo whose validity already ended, with CONFLICT `vigenciaTerminada` (a writer addition, so a promo is never born expired). `actualizar` keeps the current state, except a legacy `borrador`, which becomes `activa`. The panel has no Activar step. The save button reads "Guardar y activar" for a new promo and "Guardar cambios" when editing.
  - Delete: `promos:eliminar` soft-deletes a promo in any state and writes `promos.delete`. A deleted promo is excluded from listar, obtener (NOT_FOUND), the warnings, the preview, the engine and Hoy. `vencer` ignores it, and voids still work from snapshots. Each card has "Borrar" with a "¿Seguro?" confirmation.
  - Evidence:
    - No RED was observed for the new tests; they were written after the implementation. 44 existing tests went red because they assumed `crear` → `borrador`; they were updated as described in the writer's report.
    - `npx vitest run`: 152 files, 2470 tests passed. `npx tsc --noEmit` is clean.
    - Playwright webServer build OK. `e2e/promos.spec.ts`: 4 passed.
    - Parent spot check: 189 tests passed, tsc=0.
- L13. Owner phone retest and delivery authorization (30/11/2026): "todo anda 10 puntos, hace commits, push, pr, merge. etc". Delivery plan: T5 docs close, then chained PRs (1 T1, 2 T2 plus F1, 3 T3, 4 T4, 5 T6 plus T5 docs), each targeting main and merged in order with merge commits once CI `checks` passes.
- L14. T5 docs close: docs/features/promos.md rewritten to built behavior with "Cómo probar (dueño)" (S1-S14); notes updated in descuentos-puntuales, cuenta-en-vivo, pago-por-items, comandas-mozo, carta-publica, reservas (anfitrión), producto (decision recorded, pending row removed) and modelo-datos (`promos`, `orderItems.promo`, `promosDosPorUno`). README: promos Hecho, queue note leaves only carta-admin, Mermaid node `:::hecho`, dependencias.svg re-rendered with mermaid-cli. UI strings taken from `bars/la-cautiva/copy.ts` and the log.
