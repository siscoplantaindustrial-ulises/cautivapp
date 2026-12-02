# Feature: cocina-y-barra
Source spec: `docs/features/cocina-y-barra.md` (Etapa 2 · Riesgo: medio). Depends on pedidos-core.
Branch: `feature/cocina-y-barra`, from `main` after pedidos-core (PR #5) is merged.
Read everything until `## Log` before working.

## Specs
- S1 (§1): "Que cada sector de producción vea su cola de trabajo y marque lo que prepara, sin ver montos."
- S2 (§2): "Pantalla `/cocina` por sector: pedidos con hora, tiempo transcurrido, ítems, cantidades, variantes, notas y destino (mesa, take away, vianda)." — per L3: queue holds orders in `pendiente`, `aceptado`, `en_preparacion`.
- S3 (§2): "Ruteo automático de ítems por sector según el producto." — per L4: a product without sectors routes to the `barra` sector.
- S4 (§2, §8): "Cambiar estado de ítem: en preparación, listo." / "Ítem: `pendiente` → `en_preparacion` → `listo`."
- S5 (§2): "Aviso sonoro de pedido nuevo y resaltado de demorados."
- S6 (§2): "Indicador de pedidos listos pendientes de entrega para mozos y mostrador."
- S7 (RF1): "Cada sector ve solo sus ítems."
- S8 (RF2, R3): "Un pedido está listo cuando todos sus ítems no anulados lo están." / "Un pedido pasa a `listo` automáticamente cuando su último ítem queda listo." — per L3: the first item moved to `en_preparacion` also advances the order to `en_preparacion` (through `aceptado` when it was `pendiente`).
- S9 (RF3): "Anulaciones y cambios se muestran en la cola con marca visible."
- S10 (R1): "La cocina nunca ve importes."
- S11 (R2): "La cocina no puede anular ni borrar: solo cambiar estado de preparación."
- S12 (R4): "Un ítem se considera demorado al superar el tiempo configurado (por defecto 20 minutos)."
- S13 (§6): "Transiciones de ítem válidas."
- S14 (§7): "`orders.prepare` filtrado por sectores asignados." — per L2: optional `memberships.sectores`, assigned in `/panel/usuarios`; none assigned = all sectors (chosen on screen); assigned = only those.
- S15 (§9): "Sin conexión: banner visible; el sonido no reemplaza la información en pantalla."
- S16 (§10, §11): "Reglas con test; probado con dos pantallas (cocina y barra) y un pedido mixto." / "Pedido con plato y bebida aparece dividido por sector." / "Último ítem listo → pedido listo." / "La respuesta de la query de cocina no contiene campos de importes." / "Ítem anulado se muestra tachado y no cuenta para \"listo\"."
- S17 (§14): "Sectores reales (por defecto: cocina y barra). Tiempo de demora." — defaults apply: existing sectors (`cocina`, `parrilla`, `barra`), 20 minutes.
- Out of scope (§3): "Comandera impresa. Tiempos estimados por plato."

## Tasks
- [x] T1 — S3, S4, S8, S13, S16 (último ítem listo; anulado no cuenta): default `barra` routing on create/add, order auto-advance on item transitions and on voiding. Route: inline. Commit: aa70033
- [x] T2 — S11, S14: `memberships.sectores`, audited sector assignment mutation, sector check on `orders:prepararItem`. Risk: item 2 (permissions). Route: inline + gentle-ai-verify. Commit: 963934b
- [x] T3 — S2, S6, S7, S9, S10, S12, S16 (dividido por sector; sin importes): `cocina:cola`, `cocina:listosParaEntregar`, `configuracion.demoraMinutos`. Route: inline. Commit: e5d4d56
- [x] T4 — S2, S4, S5, S9, S12, S15: `/cocina` screen (sector selector, queue, item buttons, demora highlight, sound). Route: gentle-ai-worker (parallel with T5). Commit: c17f7f4
- [x] T5 — S6, S14: `/mozo` ready-orders indicator and sector assignment in `/panel/usuarios`. Route: gentle-ai-worker (parallel with T4). Commit: 9ca62e4
- [x] T6 — docs: implementation notes in `docs/features/cocina-y-barra.md`, `docs/modelo-datos.md`. Route: gentle-ai-worker (context backstop). Commit: c06eb7c

## Log
- L1 (user): "feat cocina-y-barra es lo que necesito que hagas ahorita"
- L2 (user decision): sectores asignados — "Campo en la membresía + asignación en panel (recomendado)": `memberships.sectores` opcional, editable en /panel/usuarios. Sin asignar = ve todos y elige sector en pantalla; con asignación = solo esos.
- L3 (user decision): entrada a cola — "Desde pendiente": todo lo creado entra directo. Al preparar, el pedido avanza solo pendiente → aceptado → en_preparacion.
- L4 (user decision): ítems sin sector — "Van a un sector por defecto": se rutean a barra si no tienen sector.
- L5 (parent decisions): delay threshold is `configuracion.demoraMinutos` (optional, default 20; no settings screen). Listo orders leave the kitchen queue and appear in the ready indicator (`/mozo`, `orders.create`). Sound is synthesized with Web Audio and enabled by a button (browser autoplay policy). The offline banner is the existing `StaffShell` `ConnectionBanner`. Items added after the order was created are marked as added (RF3 "cambios").
- L6 (evidence, T1): RED — `convex/cocinaFlujo.test.ts` 7 failed / 2 passed; GREEN — 9/9, full suite 579/579, `tsc -p convex` and eslint clean. Parent decisions: routing happens at snapshot time (`_lib/sectores.ts` `rutearItems`, seeding `barra` if missing); `_lib/pedidos.ts` `estadoPorItems` only moves forward and only while the order is pendiente/aceptado/en_preparacion (delivered items count as done; with no live item nothing moves); it runs after every item transition and after `anularItem`, not after `cancelar`. Manual `prepararPedido` stays available.
- L7 (evidence, T2): RED — `convex/cocinaSectores.test.ts` 6 failed / 2 passed (S11 already held); GREEN — 8/8, full suite 588/588, `tsc -p convex` and eslint clean. Parent decisions: `staff:setSectors` {membershipId, sectores} with `users.manage` and the ADR-007 guards (loadTarget, NOT_FOUND for unknown sectors, assertNotSelf, assertNotHigher), deduplicated, audited `staff.setSectors` (membershipView + sectores); `staff:list` returns `sectores`; a restricted member gets `FORBIDDEN` "Ese ítem es de otro sector." on items outside their sectors and on `prepararPedido` (an order spans sectors). gentle-ai-verify: S11 pass, S14 pass, no blockers; advisory: delivery (`orders.create`) is not sector-scoped (out of S14), a deleted sector would stay in an assignment (no delete path exists).
- L8 (slice boundary): slice 1 = T1+T2 (aa70033, 963934b; 472 authored lines). Next slice: T3. Push/PR remain the user's decision.
- L9 (evidence, T3): RED — `convex/cocinaCola.test.ts` + updated `configuracion.test.ts`/`_lib/carta.test.ts`: 16 failed / 19 passed; GREEN — full suite 602/602, `tsc -p convex`, root `tsc --noEmit` and eslint clean. Parent decisions: both queries live in `convex/cocina.ts`. `cocina:cola` {sectorId?} (`orders.prepare`) returns {sectores (the member's selectable sectors), demoraMinutos, pedidos}. An order (pendiente/aceptado/en_preparacion, oldest first) is in a sector's queue while it has a live item of that sector in pendiente/en_preparacion; all its items of that sector are shown (voided with motivo, `agregado`, `creadoEn`). Each field is picked one by one, so no amount ever leaves, whoever asks. Asking for an unassigned sector gives `FORBIDDEN` "No tenés asignado ese sector." `cocina:listosParaEntregar` (`orders.create`) returns listo orders with items {nombre, cantidad, anulado}. `orderItems.agregado` (optional) is set by `orders:agregarItems`. `configuracion.demoraMinutos` is optional; `getConfiguracion` returns 20 unless it is a positive integer. `convex/_generated` was committed with the regenerated api.
- L10 (slice boundary): slice 2 = T3 (e5d4d56). Next slice: T4+T5 (UI).
- L11 (parent prep for T4/T5, f3db953): `staff:sectores` (`users.manage`) lists every sector for the assignment UI (tested, 603/603). Copy is already in `bars/types.ts` + `bars/la-cautiva/copy.ts`: `copy.cocina` (`TextosCocina`), `copy.listos` (`TextosListos`), `copy.usuarios.acciones.sectores`, `copy.usuarios.hecho.sectores`, `copy.usuarios.sectores`. Workers must use these keys and not edit `bars/`. The ready indicator goes on `/mozo` and on `/panel` (Hoy), shown only with `orders.create`.
- L12 (evidence, T4/T5): two parallel gentle-ai-worker runs with disjoint surfaces. T4 added `components/cocina/pantalla-cocina.tsx` and `lib/cocina/{cola,sonido,almacen}.ts` with `lib/cocina/cola.test.ts` (9 tests: demora boundary, first load or sector change gives no new orders). The sector and sound choices persist in localStorage, and a stale sector falls back to "todos". T5 added `components/listos/listos-para-entregar.tsx` (rendered only with `orders.create`) on `/mozo` and `/panel`, sector assignment in `components/acceso/usuarios.tsx` + `selector-sectores.tsx`, and `lib/listos/hora.ts` (+ test). Neither worker observed RED: UI has no component-test setup, and the pure functions were written together with their tests. Parent re-ran the full suite (614/614), `npm run typecheck` and full-repo `eslint`, all clean, and spot-checked `pedidosNuevos` and the permission gate. Not verified: browser run, sound, tablet layout, the two-screen acceptance (§10) — pending manual check.
- L13 (slice boundary): slice 3 = f3db953 + T4 + T5 (c17f7f4, 9ca62e4). Next: T6 docs.
- L14 (evidence, T6): worker added `## 15. Implementación` to `docs/features/cocina-y-barra.md` (§1–14 untouched), aligned `docs/modelo-datos.md` (memberships.sectores, orderItems.agregado, configuracion.demoraMinutos) and added one note to pedidos-core §15. Docs-only, no tests apply. Feature closes with this commit.
- L15 (pending, user): manual check in a browser (two screens, cocina and barra, with a mixed order; sound; tablet), then push/PR/merge, all the user's decision.
- L16 (user): "funciona todo bien, ya lo probe, push y merge directamente hace" — manual check passed (sectors seeded by hand in the dev deployment: no panel button calls `sectores:asegurar`, a carta-admin gap left as follow-up); push and merge authorized.
