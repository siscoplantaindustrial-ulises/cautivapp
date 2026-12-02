# comandas-mozo

The waiter loads each table's orders from the phone: search products, pick variants, quantity and note, and send them to the kitchen. Source spec: `docs/features/comandas-mozo.md`. Branch `feature/comandas-mozo` from main c92df41.
Each "Enviar" creates one order linked to the open table session (L2). Diner-placed orders are out of scope (spec §3). The waiter-calls indicator waits for llamar-mozo (L2).

## Specs

- S1. Objetivo: "Que el mozo cargue los pedidos de cada mesa desde su celular, rápido."
- S2. Alcance: "Pantallas de mozo: Mis mesas, Mesa." Mesa gets its own route, `/mozo/mesa/[id]`, so a push can deep-link to it (L3).
- S3. Alcance: "Buscar producto, elegir variantes, cantidad y nota, enviar a cocina." RF1: "Cargar varios ítems y enviarlos juntos."
- S4. Alcance: "Ver ítems de la mesa con su estado de preparación."
- S5. Alcance: "Marcar entregado; anular ítem pendiente con motivo (si tiene permiso)." After L2 the waiter with `orders.cancel` may void an item in any state that is not paid ("Cualquier estado no cobrado"), as pedidos-core already allows.
- S6. RF2: "Ver mesas abiertas con indicador de llamados y de ítems listos." After L2 only the ready-items indicator ships now ("Dejarlo para llamar-mozo"); the calls indicator is added by llamar-mozo.
- S7. R1: "Los ítems se agregan al pedido de la sesión abierta; no hay pedidos de mesa sin sesión." After L2 every "Enviar" creates a new order with the open session's `sessionId` ("A: un pedido por envío, ligado a la sesión"); the table's order is the whole session. Escenario: "Cargar en mesa sin sesión → rechazado."
- S8. R2: "El envío es idempotente: tocar dos veces "Enviar" no duplica." Escenario: "Doble toque en Enviar → un solo pedido."
- S9. R3: "Anular un ítem ya en preparación avisa a su sector."
- S10. Validaciones: "Las de pedidos-core." Permisos: "`orders.create`; anular con `orders.cancel`."
- S11. Manejo de errores: "Sin conexión al enviar: el envío no se da por hecho; se reintenta con la misma clave."
- S12. Criterios de aceptación: "Reglas con test; cargar un pedido de 5 ítems en menos de 30 segundos en un celular." The 30-second check is the owner's test on a phone.

## Tasks

- T1 [S7 S8 S10 S11] Backend: `comandas.enviar` (`orders.create`) with the table, a client send key and items. It rejects a table without an open session, links the order to the session, and returns the same order when the same key is sent again (new optional `orders.claveEnvio` + index). Tests for each rule. Route: inline. Risk: none. Done, commit 1b058b9 (RED: module missing; suite 1290/1290, tsc and eslint clean).
- T2 [S9] Backend: voiding an item `en_preparacion` notifies its production sectors with a push. Tests. Route: inline. Risk: none: `orders.anularItem` has no UI caller yet, and its only new effect is the requested R3 aviso; errors, return value and audit are unchanged (ordersAnulacion tests green). Done, commit 448a2b0 (RED: 4 notify cases failed; suite 1296/1296).
- T3 [S4 S6] Backend queries: the table's session items with their preparation state, and a ready-items count per table in `salon.mesas`. Tests. Route: inline. Risk: none (`salon.mesas` only gains `sesion.listos`). Done, commit after 448a2b0 (RED: `comandas:mesa` missing, `listos` absent; suite 1300/1300; `convex codegen` refreshed `api.d.ts` and pushed functions to the dev deployment).
- T4 [S2-S5 S11] Waiter UI `/mozo/mesa/[id]`: items by state, Entregar, Anular with motivo (only with `orders.cancel`), and the loader (search, variants, quantity, note, cart, Enviar with a stable key that retries offline). Route: inline for the parts already in place, then gentle-ai-worker for the screens because of the context backstop. In place, uncommitted: `lib/comandas/comanda.ts` and its tests, 10/10. They cover the cart, the send key locked until it is confirmed (`iniciarEnvio`, `envioConfirmado`, `envioRechazado`, `esRechazoDelServidor`), `ordenarItems` and `seleccionCompleta`. Also `comandas.mesa({mesaId: string})`, which returns null for a malformed or foreign id (18/18), and the copy in `bars/la-cautiva/textos-comandas.ts`. Done (gentle-ai-worker):
  - The `/mozo/mesa/[id]` route and `components/comandas/pantalla-mesa.tsx`.
  - The comanda is persisted in localStorage as `comanda:<sessionId>` (`lib/comandas/persistencia.ts`, 3 tests).
  - Checks: suite 1314/1314, tsc and eslint clean; the worker's `next build` exit 0.
  - No browser or e2e check: there is no auth fixture for /mozo. The owner's phone test covers it.
- T5 [S2 S6] Mis mesas: the ready-items indicator and navigation to the Mesa route, keeping the e2e `/mozo` cargando/vacio contract. Route: gentle-ai-worker together with T4 (same screens). Done: the "N listos" badge on TarjetaMesa and the "Pedidos de la mesa" link in MesaOcupada. The cargando/vacio texts are unchanged.
- T6 [S1-S12] Docs (`docs/modelo-datos.md`, `docs/features/comandas-mozo.md` §14, pedidos-core note), final checks, and the owner's 5-item, 30-second phone test (S12). Route: inline. Docs done. Slice boundary: the backend (1b058b9, 448a2b0, 0757bc4) is past 400 lines; the UI is in its own commit. Owner phone test passed (L5).

- T7 [S5 L5] Bug: delivering every item of a mesa order left it `listo`, so it stayed in Listos para entregar (on /panel Hoy and /mozo) and could be delivered again. `estadoPorItems` now gets the channel: a mesa order whose live items are all delivered becomes `entregado`. Take-away and vianda orders are unchanged, because their delivery also charges them. Route: inline. Risk: item 3, the shared `estadoPorItems` (orders, cocina). Covered by a take-away test that keeps the previous behavior, and the full suite is green. Done (RED: 3 cases failed; suite 1318/1318).
- T8 [S6 L6] Mis mesas card: the title "Mesa N" is smaller (`text-2xl`) and on one line, the Ocupada/Libre badge sits under it, and the card clips its content so nothing overflows. The same applies to free tables. Route: inline. Risk: none. Done (tsc and eslint clean; owner checked it on the phone, see odd/tasks/panel-mobile-y-pagos.md L6).
- The panel requests in L5 (remove Hoy, rename Pedidos, tab counters) are a separate feature: `odd/tasks/panel-contadores.md`.

## Log

- L1 (25/11/2026, user): "holis vamos con la feat comandas-mozo"
- L2 (25/11/2026, user decisions): Pedido por envío: "A: un pedido por envío, ligado a la sesión (Recomendado)". Llamados: "Dejarlo para llamar-mozo (Recomendado)". Anular ítem: "Cualquier estado no cobrado".
- L3 (exploration): `orders.sessionId` and index `by_session` exist, but no mutation sets them or checks the session (`convex/orders.ts:38` `crear`). There is no send key; `idempotencyKey` exists only in payments. `anularItem` (`convex/orders.ts:215`) does not notify sectors; `avisarPedidoNuevo` (`convex/_lib/avisosPedido.ts:35`) is the model. `salon.mesas` has no ready-items data. `DetalleMesa` in `components/mozo-mesas/pantalla-mozo-mesas.tsx` has no route. There is no `waiterCalls` table. The default `mozo` role has `orders.create` but not `orders.cancel`. Agent decision: Mesa gets the route `/mozo/mesa/[id]`.
- L5 (25/11/2026, user): "anda todo perfecto. algo q note igual es que por mas q marque como entregado, en http://192.168.0.61:3000/panel en la pestaña "hoy" aun figuraban los pedidos y podia volver a marcar entregados, cosa que no deberia ser asi. otra cosa, vamos a quitar la seccion "hoy" pq no muestra informacion importante, y la seccion pedidos la vamos a renombrar a take away. ademas quisiera que si hay un pedido de take away, pagos para revisar, reservas, vianda reservada, etc. salga un circulito al lado del nombre de la pestaña con el numero de cosas a revisar ahi, pq sino hasta que yo no entre a la pestaña no me entero de nada, tene en cuenta que las notificaciones quizas no se escuchan por la musica, puede pasar por alto"
- L6 (25/11/2026, user, with a screenshot of the Mesa 1 card where the title wraps and the badge overflows): "aca hay que mejorar la ui. fijate que se sale todo del cuadro, hace mas chica la letra de Mesa 1 cosa que entre en una sola linea y debajo el cartelito de ocupada y ya, lo mismo para las libres"
- L4 (agent decisions, T2-T3): R3 warns only for an item `en_preparacion` (pending was not started, ready is done), never the member who voids, text "Mesa N · 2× Milanesa" without amounts (avisos R5). `comandas.mesa` needs `orders.read`, lists the open session's items in send order, and shows a cancelled order's items as voided, without amounts (cuenta-en-vivo owns them).
- L7 (25/11/2026, user): "listo todo, funciona de 10, commit push y merge, los pr por separados para mejor lectura".
