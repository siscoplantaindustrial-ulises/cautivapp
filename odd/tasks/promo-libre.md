# promo-libre

A new "libre" promo (for example "pizza libre"): the owner marks the products that enter it and the diner pays one fixed amount per person. It is opt-in, never automatic: on a libre day a product still loads at its normal menu price unless the waiter marks it "va por la libre". So someone who only wants one pizza pays its real price.
Planned 11/12/2026 on branch `docs/planificacion-reservas-y-promos`. Implement on a feature branch from main, after `promos-2x1-claro` (both touch the panel promo form). Related: `odd/tasks/promos.md`, `docs/features/promos.md`, ADR-013, `odd/tasks/pago-por-items.md`. Owner decisions: L2. Agent decisions: L3.

## Specs

- S1. Goal. User (L1): "lo que es por ejemplo "pizza libre" no podemos hacerla pq no esta la opcion, solo hemos puesto 2x1 y descuentos, falta la opcion esta de x comida libre, donde se marcan las comidas que entran dentro de esto y solo se cobra un monton fijo por este."
- S2. Normal price stays possible. User (L1): "ojo como lo implementamos te cuento por que: supongamos que hoy hay pizza libre como dije en el ejemplo, por lo que marcamos todas las pizzas como que entran en la promo, pero que pasa si alguien pide una pizza normal por fuera de esta promo, digamos solo quiere comer una pizza y ya, tiene que poder pagar el monto real de la pizza y no la promocion, porque el precio varia." Owner (L2): "Va a precio normal; el mozo marca 'va por la libre' para que salga $0 (recomendado: nunca se regala por error)". Not chosen: "Va por la libre ($0); el mozo marca 'precio normal' para cobrarla".
- S3. Charge. Owner (L2): "Por persona: cada uno que entra en la libre paga el monto fijo (recomendado)". Not chosen: "Por mesa: un monto fijo para toda la mesa".
- S4. Channel. Owner (L2): "Solo el mozo (comanda)". Not chosen: "Mozo y comensal desde el celular".
- S5. Limit. Owner (L2): "Sin límite mientras dure el horario de la promo". Not chosen: "Tope opcional por persona, configurable en la promo".
- S6. Out of scope: take-away and viandas (promos S5), the diner loading a libre, and any change to the existing percent, amount and 2x1 types.

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 | S1-S5 | Backend: promo type `libre` (fixed amount per person, products and categories, validity, days, window; no usage limit) with validation; the automatic engine never applies a libre; loading the libre item per person and loading an eligible product "por la libre" at $0 in `comandas:enviar` / `orders:agregarItems`, rejected (CONFLICT, clear message) when the session has no libre item, the product isn't eligible, or the window is over; item snapshot; audit; ADR-013 amendment. Tests through the public mutations for every rejection, including that a rejected load leaves items, totals and promo counters unchanged. Surfaces: `convex/_lib/promos.ts`, `convex/_lib/promosPedido.ts`, `convex/promos.ts`, `convex/comandas.ts`, `convex/orders.ts`, `convex/schema.ts`, `docs/decisiones/ADR-013-promos.md`, their tests. gentle-ai-worker. Risk: item 6 (wrong money with no visible error), item 3 (shared promo engine and bill totals) | `ca320c5` |
| T2 | S1, S3, S5 | Panel `/panel/promos`: the "Libre" type in the form (amount per person, products and categories, no usage limit field), its preview and list label. Surfaces: `components/promos-panel/`, `bars/la-cautiva/copy.ts`, their tests. gentle-ai-worker. Risk: none | `17fb3aa` |
| T3 | S2-S4 | Waiter comanda: load the libre while it is active (quantity = people), assignable to people like any item; a "Va por la libre" toggle, off by default, only on eligible products and only when the table has a libre; "por la libre" label in the comanda, the bills and kitchen. Surfaces: the waiter comanda and bill components, the kitchen and bar components, `bars/la-cautiva/copy.ts`, their tests. gentle-ai-worker. Risk: item 3 if it changes shared bill rendering | T3_COMMIT |
| T4 | S1-S6 | Diner Hoy lists the active libre with its amount per person; docs: `docs/features/promos.md`, `docs/modelo-datos.md`, `docs/guia-de-uso.md`, features README. gentle-ai-worker | — |

## Log

- L1. User request (11/12/2026), verbatim: "Tenemos varios cambios a implementar asiq necesito que bajemos todo a documentacion para hacerlo en varias sesiones. Primero que nada me piden ver las mesas reservadas en el mes, un historial quizas podria servirnos, luego tenemos un tema con las promos, lo que es por ejemplo "pizza libre" no podemos hacerla pq no esta la opcion, solo hemos puesto 2x1 y descuentos, falta la opcion esta de x comida libre, donde se marcan las comidas que entran dentro de esto y solo se cobra un monton fijo por este. ojo como lo implementamos te cuento por que: supongamos que hoy hay pizza libre como dije en el ejemplo, por lo que marcamos todas las pizzas como que entran en la promo, pero que pasa si alguien pide una pizza normal por fuera de esta promo, digamos solo quiere comer una pizza y ya, tiene que poder pagar el monto real de la pizza y no la promocion, porque el precio varia. otra cosa que me han comentado es que para ellos se ve poco intuitivo el tema del 2x1 [Image #1] en la imagen te muestro como lo ven ellos, yo entiendo que se trata de la promocion porque la programe yo xd asique lo tengo claro, pero hay que dejarlo explicito para los empleados del bar. organizamos todo y luego mando las tareas para arrancar a trabajar"
- L2. Owner decisions (gentle_ui form "Decisiones: historial de reservas, promo libre y 2x1 claro", 11/12/2026):
  - Charge: "Por persona: cada uno que entra en la libre paga el monto fijo (recomendado)".
  - Default when loading an eligible product: "Va a precio normal; el mozo marca 'va por la libre' para que salga $0 (recomendado: nunca se regala por error)".
  - Who loads it: "Solo el mozo (comanda)".
  - Limit: "Sin límite mientras dure el horario de la promo".
  - Docs: "Rama nueva desde main solo para los docs y commit ahí".
- L3. Agent decisions, which the owner can override:
  - (a) The libre is a new type in the existing `promos` table, reusing validity, days, window, products and categories. It is not a menu product: it shows up in the waiter comanda only while the promo is active, as "<nombre> — $X por persona".
  - (b) Loading the libre for N people creates the libre item at the fixed price with quantity N. People assignment works like any item (pago-por-items), so each person can pay their own libre.
  - (c) Items "por la libre" are stored at $0 with a snapshot of the libre (promo id and name, R4 of promos). They go to the kitchen like any item, with a "por la libre" label.
  - (d) Items por la libre get no other promo. The libre item gets no automatic promo, but staff discounts (descuentos puntuales) apply to it like to any item.
  - (e) Eligible products loaded at normal price keep the current rules, including any other active automatic promo.
  - (f) "Sin límite" means unlimited eligible items por la libre per table while the window is open. The app doesn't check which person ate which item.
  - (g) When the window ends, no new libre or por la libre items can be loaded. Items already loaded keep their prices.
  - (h) Voiding the libre item while the table still has active por la libre items is rejected with a clear message. Open question for the owner: should it instead re-price those items at normal price?
- L4. Owner decisions (ask_user_question, session start of implementation):
  - Order: "Arrancar promo-libre ya (T1 backend primero)" (before promos-2x1-claro; T2 rebases on 2x1-claro if it lands first). Not chosen: "Hacer primero promos-2x1-claro".
  - L3 (h) confirmed: "Rechazar con mensaje claro". Not chosen: "Recalcular esos ítems a precio normal".
  - Implementation branch: `feature/promo-libre` from `d7a37bf` (main 4c2a97f + this plan).
- L5. T1 evidence (`ca320c5`, 878 authored lines, 560 of them `convex/promosLibre.test.ts`):
  - Writer: RED 35/36 failing (`Expected one of literal ... got "libre"`), GREEN `npx vitest run` 164 files / 3116 tests passed; `BAR_ID=la-cautiva NEXT_PUBLIC_CONVEX_URL=https://example.convex.cloud npm run typecheck` 0 errors.
  - Deviations: `orderItems.productId` is optional (the libre item is not a product); new `orderItems.libre {promoId, nombre, rol: "cobro" | "porLaLibre"}`; the libre item has no sector and is born `entregado`; `estadoPorItems` ignores libre `cobro` items while the order has other live items (an only-libre order becomes `entregado`); no new audit action (`promos.*` actions and the item snapshot are the trail).
  - Independent verify (gentle-ai-verify): pass on S1-S5 and L3 (a)-(h), no blockers. Its notes for later tasks: `promosPublicas:vigentes` returns libre and `lib/promos/texto.ts` would render it as "$ X off" (T4); `lib/promos-panel/formulario.ts` and `formulario-promo.tsx` don't know `libre` (T2); `comandas:mesa` / `orders:obtener` don't expose `libre` yet (T3).
  - Slice: the branch passed ~400 authored lines with T1 alone; slice boundary after `ca320c5`. Delivery shape is chosen when publishing.
- L6. T2 evidence (`17fb3aa`): writer RED 9/39 failing, GREEN 39/39 focused, `npx vitest run` 3125 passed, typecheck 0 errors. Copy interface `TextosPromosPanel` in `bars/types.ts` extended (the only bar is la-cautiva). The list's "unidades bonificadas" line is hidden for libre.
- L7. T3 evidence: writer RED on the new `lib/comandas/libre`, convex query and bill-label tests; GREEN `npx vitest run` 166 files / 3151 tests passed, typecheck 0 errors. Independent verify (risk item 3: shared bill rendering, comanda persistence, query shapes): S2-S4 pass, no blockers. Its should-fix (a line marked por la libre could not be unmarked once the table's libre was gone) is fixed with `puedeAlternarPorLaLibre`: a marked line can always be unmarked, and marks are never cleared silently. Probe tests added for that and for legacy persisted comandas. Bill items expose `promoLibre` (because `libre` already means the pago-por-items fraction). The libre `cobro` item is hidden from the kitchen queue. Not labelled: the payment item pickers and the kitchen `listosParaEntregar` list.
