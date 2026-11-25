# cuenta-en-vivo

The diner sees their table's bill live on the phone, and the waiter can register a simple manual payment of the whole saldo so that closing a table (R10) no longer always asks for a motivo. Branch `feature/cuenta-en-vivo`, from main c7288d7. Risk: high (money invariants, an anonymous diner query, shared payment code).
Source: docs/features/cuenta-en-vivo.md and the roadmap (L2). Out of scope (L3): PDF receipt for mesa, partial or per-person payments, online "en proceso" payments (pago-en-mesa), discounts and host bonificados (descuentos-puntuales, pago-por-items).

## Specs

- S1. "Pantalla Mi mesa con la cuenta como ticket: ítems, descuentos, consumo, pagado, en proceso y saldo." Discounts do not exist yet: the descuentos line shows only when it is greater than 0. "En proceso" is 0 for a mesa until pago-en-mesa, and shows only when greater than 0 (L4).
- S2. "Marca de ítems ya pagados". An item is marked paid when its order is fully cobrado (L4). "ítems del anfitrión bonificados" is out of scope (L3).
- S3. "RF1. Cada ítem cargado, anulado o descontado aparece sin recargar." Acceptance: "ítem cargado por el mozo aparece en el celular del comensal en menos de 2 segundos."
- S4. "R1. Solo se ve con acceso válido de la sesión." The diner query takes `{qrId, token}` and resolves the session through `sesionDelAcceso`; it never accepts a sessionId from the client. Revoked access, closed session, a pending access, or a token of another table returns no bill.
- S5. "R2. Totales calculados en el servidor con pedidos-core." The session bill sums the non-cancelled orders of the session (each "Enviar" creates an order), excluding voided items, using the existing helpers in `convex/_lib/totales.ts`, `convex/_lib/pedidos.ts` and `convex/_lib/cobros.ts`.
- S6. "R3. No muestra quién pagó cada parte, solo qué está pagado." Scenario: "La respuesta no contiene datos de quién pagó." The response carries no `registradoPor`, MP ids, `externalReference`, `reciboId`, `medio`, payment timestamps, nor access `dispositivo`/`tokenHash`.
- S7. "R4. Consumo − descuentos = pagado + en proceso + saldo, siempre." Tested for every state the tests build (no payment, paid, refunded, voided item, cancelled order).
- S8. "Acceso revocado o sesión cerrada: la pantalla lo dice y vuelve a la carta." Scenario: "Cierre de mesa con comensal mirando → pantalla de sesión cerrada."
- S9. "Permisos: Comensal con acceso; personal con `orders.read`." Staff sees the same bill for a table with `orders.read`.
- S10. Manual mesa payment: "Saldo completo, un pago por pedido (Recomendado)". The waiter with `payments.register` registers efectivo or transferencia for the whole session saldo. It creates one approved payment per order that still has saldo, audited as `payments.register`, with no change to the `payments` schema and no partial amounts. "No por ahora (Recomendado)": no PDF receipt is issued for mesa payments.
- S11. Closing a table (mesas-y-sesiones R10) asks for a motivo only when the session saldo (S5) is greater than 0. Take-away, viandas and recibos behave exactly as before.
- S12. Voided items: "Tachados, sin monto ni motivo (Recomendado)". The diner sees them struck through, with no amount and no `motivoAnulacion`; they do not count in consumo.

## Tasks

- T1 [S4 S5 S6 S7 S9 S12] Backend bill: a session bill aggregation in `convex/_lib/cobros.ts` (the only place that asks about payments), the public query `mesas:cuenta({qrId, token})` and a staff equivalent behind `orders.read`, coverage registration, tests. Route: gentle-ai-worker. Risk: item 2 (anonymous access), item 6 money invariant.
  Done by gentle-ai-worker (commit 2ab8e75; that slice is 557 lines with the task doc, past ~400, so the PR shape is chosen when publishing):
  - Added `convex/_lib/cuenta.ts` with `cuentaDeSesion`, `enProcesoDelPedido` in `cobros.ts`, `mesas:cuenta({qrId, token})` in `PUBLIC_LEVEL`, and `comandas:cuenta({mesaId})` with `orders.read`.
  - `convex/cuenta.test.ts` has 23 tests. RED: 23/23 failed (no export). GREEN: 23/23 passed. Full suite 1404/1404, tsc and eslint clean. Parent spot check: 23/23.
  - Decisions (L5): `pagado` is net of non-rejected refunds. `enProceso` = pending + processing. `saldo` is derived and never clamped, so a negative saldo means credit for the table. An item is `pagado` when its order's net cobrado ≥ the order's live total.
- T2 [S10 S11 S7] Manual mesa payment and R10 by saldo. Route: gentle-ai-worker after T1. Risk: item 3 (shared `cobros`/`pagosOrden`/`tieneSaldoPendiente`).
  Done by gentle-ai-worker (commit: feat(cuenta) T2):
  - `comandas:cobrar({mesaId, medio})` requires `payments.register` and returns `{pagos, total}`. It goes through `cobrarSesion` in `convex/_lib/pagosOrden.ts` and the per-order saldos of `cuentaConPedidos` in `convex/_lib/cuenta.ts`.
  - It schedules no receipt. `emitirReciboPago` and `reintentarRecibos` already skip mesa orders.
  - `tieneSaldoPendiente` is now `cuentaDeSesion(...).saldo > 0`. One R10 test in `convex/mesas.test.ts` changed: its "paid" order had a 100 payment against a 300000 flan, so it now pays 300000.
  - `convex/cobroMesa.test.ts` has 18 tests. RED: 14/17 failed, then the credit test failed on its own. GREEN: 18/18. Full suite 1422/1422, tsc and eslint clean. Parent spot check: cobroMesa + mesas 47/47.
  - Rejections (L6), all with nothing written:
    - no open session: "La mesa no está abierta."
    - saldo ≤ 0 or a double tap: "La mesa no tiene saldo para cobrar."
    - a payment en proceso: "La mesa tiene un pago en proceso: esperá a que se resuelva antes de cobrar."
    - an order in credit: "La mesa tiene saldo a favor: resolvelo con una devolución antes de cobrar."
  - Invariant: the sum charged equals the session saldo.
- T3 [S1 S2 S3 S8 S12 S10] UI: Mi mesa ticket (live), and "Cobrar" on the waiter's table screen. Route: gentle-ai-worker after T2.
  Done by gentle-ai-worker (commit: feat(cuenta) T3):
  - `lib/cuenta/cuenta.ts` holds `vistaCuenta` and `puedeCobrar`, with 5 tests. RED: the module was missing. GREEN: 5/5.
  - `components/cuenta/ticket-cuenta.tsx` and `cobrar-mesa.tsx` are new.
  - Mi mesa shows the ticket from `mesas:cuenta`. The waiter's table screen gets a "Cuenta" tab with Cobrar: it picks the medio, then confirms with "Cobrar $ X en efectivo". Double taps are guarded.
  - Texts are in `bars/la-cautiva/textos-cuenta.ts`, and `sesion.pronto` was removed.
  - Full suite 1427/1427, tsc, eslint and next build OK. Parent spot check: lib/cuenta 5/5, tsc clean.
  - Not rendered in a browser: diner access and the staff screens need live session data. The owner's phone check is pending.
  - Fix after verify (L7): the "Cobraste $X" notice now lives in `CuentaMesa`'s state, so it survives when `CobrarMesa` unmounts. The fix only moves UI state, so there is no unit test. Suite 1427/1427. Parent spot check: tsc and eslint clean.
- T4 done: docs d674d51, with ADR-009. Independent verify passed S1-S12 (L7).
- T4 Docs (feature spec, modelo-datos, decision of per-order payment) and independent verify of S1-S12. Route: gentle-ai-worker (docs) + gentle-ai-verify.

## Log

- L1 (25/11/2026, user): "vamos a trabajar en la feat cuenta en vivo, fijate que es de riesgo alto asique hay que ver como implementarla antes de empezar". Then, after the plan: "si".
- L2 (roadmap, 24/11/2026, user): "entonces hacemos todo menos stock, caja-diaria, puntos y reportes. el resto se hace TODO". Order: comandas-mozo → cuenta-en-vivo (with a simple manual mesa payment) → llamar-mozo → …
- L3 (25/11/2026, user decisions):
  - Pago de mesa: "Saldo completo, un pago por pedido (Recomendado)".
  - Recibo: "No por ahora (Recomendado)".
  - Anulados: "Tachados, sin monto ni motivo (Recomendado)".
- L4 (exploration and agent decisions):
  - Diner access: `convex/_lib/mesas.ts` `accesoDelToken` / `sesionDelAcceso` (active access + open session, sha256 token). `components/mesa-comensal/mi-mesa.tsx` already shows `TerminoAcceso` when the session closes.
  - Schema: `orders.sessionId` (index `by_session`), orders store no amounts; `orderItems.precioUnitario`, `cantidad`, `anulado`; `payments` only has `orderId`; no discounts table.
  - Helpers: `calcularTotales` (`convex/_lib/totales.ts`), `subtotal`/`itemsDelPedido` (`convex/_lib/pedidos.ts`), `cobrosDelPedido`/`pedidoCobrado` (`convex/_lib/cobros.ts`), `montoDelPedido`/`cobrarAlEntregar` (`convex/_lib/pagosOrden.ts`, take-away and viandas only, rejects a second payment of the same order), `itemsDeSesion` (`convex/_lib/comandas.ts`, no amounts), `tieneSaldoPendiente` (`convex/_lib/mesas.ts`, boolean "some order without payment").
  - New public queries go in `PUBLIC_LEVEL` in `convex/_test/coverage.helper.ts`.
  - Agent decisions: descuentos and "en proceso" lines hide at 0; an item is "pagado" when its order is fully cobrado.
- L5 (T1 worker decisions): R4 holds as consumo − descuentos = pagado + enProceso + saldo. `created` payments are excluded from enProceso. Negative saldo (paid item later voided) is credit for the table; T3 shows it as "a favor". Staff denial returns NOT_FOUND, like the other member queries.
- L6 (T2 decisions): the parent added the credit guard after the worker flagged that charging every owing order could exceed the session saldo when another order is in credit. Collection is all-or-nothing.
- L7 (independent verify, gentle-ai-verify): S1-S12 PASS by code reading. The full suite passes 1427/1427 and tsc is clean. The 2-second timing in S3 was not measured, since that needs a browser.
  - Defects found:
    - Low: the "Cobraste $X" confirmation is lost when the Cobrar action unmounts after saldo reaches 0. It is being fixed in T3.
    - Advisory for pago-en-mesa: R10 uses saldo net of en proceso, so a table whose only unpaid amount is an en-proceso payment closes without a motivo. This cannot happen today because mesas have no online payments. pago-en-mesa must decide how to handle it.
    - Info: an all-voided or zero-total order no longer forces a motivo, which matches S11.
- L8 (25/11/2026, user, owner phone check passed): "listo anda bien todo. algo que estaba pensando es, para cuando hagamos los pagos parciales y sea todo mas facil, por mas que se una un solo dispositivo a la mesa, cuando el mozo va a cargar la comanda pueda ponerle un nombre al item, por ejemplo, voy a atender la mesa 3, donde hay 3 personas, pepito pidio coca cola y arroz, se carga la comanda a nombre de pepito mesa 3, desps maria en la misma mesa me encarga una pizza y una cerveza, se carga la comanda a nombre de maria en mesa 3. entonces en la cuenta en vivo los items se ven por separado por persona, y subtotal, para saber cuanto tiene que pagar cada uno. despues deberiamos ver como lo adaptamos en caso de platos compartidos, volvemos al mismo ejemplo de antes. pepito se pide la coca y el arroz, y maria la pizza con 2 cervezas, pero lautaro comparte pizza con maria, por lo que no tiene nada cargado a su nombre pero la pizza tiene que dividirla con maria, en este ejemplo puntual no pasa nada, simplemente dividen la pizza entre 2 y saben cuanto poner cada uno. el problema viene en una mesa de cumpleaños por ejemplo, con 10 personas, multiples pedidos, ahi esta el lio real para organizar todo." This is a future idea for pago-por-items, not part of this feature.
