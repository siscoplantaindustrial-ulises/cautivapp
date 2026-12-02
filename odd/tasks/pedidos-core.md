# Feature: pedidos-core
Source spec: `docs/features/pedidos-core.md` (Etapa 2 · Riesgo: alto). Depends on carta-admin, auditoria (and carta-publica's `calcularPrecio`).
Branch: `feature/pedidos-core`, from `main` after carta-publica (PR #4) is merged.
Read everything until `## Log` before working.

## Specs
- S1 (§1): "Un solo modelo de pedido para mesa, take away y vianda, con importes calculados en el servidor."
- S2 (§2): "Pedido con canal, estado, sesión o cliente, y totales." — per L4: no `sessionId`/`customerId` yet (added as optional fields by mesas-y-sesiones / take-away); totals are computed on read, not stored (L6).
- S3 (§2): "Ítems con snapshot de producto y variantes, cantidad, notas, sector de producción y estado de preparación."
- S4 (§2): "Funciones de dominio: cálculo de totales, aplicación de descuentos, reparto con `allocate`." — per L2: pure functions only; no `discounts` table (descuentos-puntuales).
- S5 (§2, RF3): "Anulación de ítems y pedidos con motivo." / "Anular ítems o el pedido completo."
- S6 (RF1): "Crear pedido con ítems y variantes." — per L5: staff only, `orders.create`.
- S7 (RF2): "Agregar ítems a un pedido abierto (mesa)." — per L4: canal `mesa` in `pendiente`, `aceptado` or `en_preparacion`.
- S8 (RF4): "Consultar totales: consumo, descuentos, total, cobrado, saldo." — per L2/L3: descuentos 0 and cobrado 0 until those modules exist.
- S9 (R1): "El cliente manda productos, variantes, cantidades y notas; nunca precios ni totales."
- S10 (R2): "Cada ítem guarda nombre, descripción, variantes y precio del momento."
- S11 (R3): "Total = suma de ítems no anulados − descuentos, nunca negativo."
- S12 (R4): "Un descuento sobre el pedido se reparte entre ítems con `allocate`; la suma es exacta."
- S13 (R5): "No se borran pedidos confirmados ni ítems con impacto financiero; se anulan con motivo y auditoría."
- S14 (R6): "Anular un ítem ya cobrado exige registrar una devolución." — per L3: `itemCobrado` hook (false until payments exist), tested with a test override.
- S15 (R7): "No se pueden pedir productos inactivos o agotados."
- S16 (§6): "Cantidad entera 1–99; variantes según mínimo y máximo del grupo; notas hasta 140 caracteres."
- S17 (§7): "`orders.create`, `orders.cancel`. Cocina: `orders.prepare` sin montos."
- S18 (§8): "Pedido: `pendiente` → `aceptado` → `en_preparacion` → `listo` → `entregado`; desde `pendiente`, `aceptado` o `en_preparacion` → `cancelado`. Cada canal puede saltar estados (vianda: `aceptado` → `listo`). Ítem: `pendiente` → `en_preparacion` → `listo` → `entregado`, o `anulado`. Toda transición valida estado previo y permiso."
- S19 (§9): "Producto agotado entre que se arma y se confirma: el pedido falla indicando qué ítem."
- S20 (§10): "Reglas y transiciones con test; pruebas financieras de `docs/testing.md` sobre totales en verde." — fixed cases: "$100,00 entre 3 → 33,34 + 33,33 + 33,33." / "$10.000,00 entre 3 → 3.333,34 + 3.333,33 + 3.333,33." / "15 % de descuento sobre una cuenta de varios ítems: la suma del reparto es exactamente el descuento." / "Invariante en todos: consumo − descuentos = cobrado − devuelto + saldo pendiente."
- S21 (§11): "Cliente manda un precio en el payload → ignorado o rechazado." / "Cambio de precio después del pedido no altera su total." / "Descuento del 15 % sobre 4 ítems: reparto exacto." / "Transición inválida (`entregado` → `en_preparacion`) → rechazada." / "Anular ítem cobrado sin devolución → rechazado."
- S22 (§13): "Errores de redondeo: concentrados en `allocate`."
- S23 (§14): "Política de cancelación con cargo (por defecto: sin cargo)." — default applies: no charge.
- S24 (carta-admin L3): `productoTieneVentas` answers from `orderItems` instead of `false`.
- Out of scope (§3): "Cobro (pagos-mercadopago, pago-en-mesa). Interfaces de cada canal."

## Tasks
- [x] T1 — S4, S8, S11, S12, S20, S21 (15 % case), S22: pure `allocate` and order totals (`convex/_lib/allocate.ts`, `convex/_lib/totales.ts`) with the fixed financial cases. Route: inline. Commit: 3537832
- [x] T2 — S1, S2, S3, S6, S9, S10, S15, S16, S19, S21 (price payload, later price change), S24: schema `orders`/`orderItems`, `orders:crear`, real `productoTieneVentas`. Route: inline. Commit: c243c89
- [x] T3 — S7, S8, S17, S18, S21 (invalid transition): add items, order/item transitions with permissions, read queries (with totals; kitchen view without amounts). Route: inline. Commit: 7649da2
- [x] T4 — S5, S13, S14, S21 (paid item), S23: void item / cancel order with motivo + audit, `itemCobrado` hook. Route: tests inline, implementation gentle-ai-worker (context backstop). Commit: fedd477
- [x] T5 — docs: implementation notes in `docs/features/pedidos-core.md`, `docs/modelo-datos.md`, carta-admin R4 note. Route: gentle-ai-worker (context backstop). Commit: see L15

## Log
- L1 (user): "continua con la feat pedidos-core"
- L2 (user decision): descuentos — "Solo funciones puras (recomendado)": `allocate` and totals take discounts as a parameter; orders have 0 discounts until descuentos-puntuales adds the table.
- L3 (user decision): cobros/R6 — "Punto de conexión, como ventas (recomendado)": `itemCobrado` returns false and cobrado = 0 until payments exist; R6 is tested with a test override, like `productoTieneVentas`.
- L4 (user): "dale si" — accepting "Sin sessionId por ahora": a `mesa` order accepts new items while it is not `listo`, `entregado` or `cancelado`; mesas-y-sesiones adds `sessionId: v.optional(v.id("tableSessions"))` later.
- L5 (user decision): "Solo personal con orders.create (recomendado)": staff `authMutation`; customers/public enter through take-away and viandas reusing the same core.
- L6 (parent decision): totals are computed on read from items (no stored totals) so there is one source of truth; `retiroEn`/`formaDePagoElegida`/`customerId` arrive with their channel features as optional fields.
- L7 (evidence, T1): RED — `convex/_lib/totales.test.ts` failed to load (modules missing); GREEN — 15/15 pass; `tsc -p convex` and eslint clean. Parent decisions: percentage discounts each apply to consumo (no compounding), rounded to the nearest cent; their sum is capped at consumo (R3); `allocate` uses BigInt largest remainder, ties by position, and rejects empty/negative/non-integer input or all-zero weights with a positive total.
- L8 (evidence, T2): RED — `convex/orders.test.ts` 14/14 failed (`Could not find module for: "orders"`); GREEN — 14/14; full suite 536/536, `tsc -p convex` and eslint clean. Parent decisions: a product whose category is inactive counts as not available (same rule as carta-publica R1); unavailable/sold-out errors are `CONFLICT` naming the product (`"Flan" está agotado.`); a price/total in the payload is rejected by the strict argument validator; `productoTieneVentas` counts any item, voided or not; the old carta-admin hook test now stubs the db. Native assess over origin/main..c243c89: risk medium, reviewDue false (under budget), no independent verifier.
- L9 (slice boundary): slice 1 = T1+T2 (3537832, c243c89; 810 authored lines, past the ~400-line slice because T2's tests are long). Next slices: T3, then T4+T5. Push/PR remain the user's decision.
- L10 (evidence, T3): RED — `convex/ordersFlujo.test.ts` against the T2 `orders.ts`: 17/17 failed; GREEN — 18/18 (plus the cobros-hook test); full suite 554/554, `tsc -p convex` and eslint clean. Parent decisions: transitions are split by declared permission instead of the restricted `"member"` marker (wrapper-coverage allowlist): `orders:atenderPedido` (`orders.create`: aceptado, entregado), `orders:prepararPedido` (`orders.prepare`: en_preparacion, listo), `orders:prepararItem` (`orders.prepare`), `orders:entregarItem` (`orders.create`); canal skips live in `_lib/pedidos.ts` (only vianda aceptado → listo); `cancelado` is reachable only through cancelling (T4); a voided item or an item of a cancelled order cannot move. `orders:obtener` (`orders.read`) shows amounts and `totales` only with `orders.create` or `orders.cancel`; kitchen gets no amounts. `_lib/cobros.ts` `cobrosDelPedido` returns 0/0 with a test override.
- L11 (slice boundary): slice 2 = T3 (7649da2).
- L12 (parent decision, T4 design): `orders:anularItem` {itemId, motivo} and `orders:cancelar` {orderId, motivo}, both `authMutation` with `orders.cancel`. Motivo trimmed, mandatory (`INVALID_INPUT` "Indicá el motivo."), ≤ 500 chars (audit limit, `INVALID_INPUT`). Voiding: any `estadoPreparacion` (even entregado); already voided or order cancelado → `INVALID_TRANSITION`; R6: `itemCobrado(ctx, itemId)` true → `CONFLICT` "Registrá la devolución antes de anular un ítem cobrado."; patches `anulado: true`, `motivoAnulacion`; audit `orderItems.void` (entidad `orderItems`, antes/despues = {anulado, nombre, cantidad, precioUnitario, estadoPreparacion}, motivo). Cancelling: only from pendiente/aceptado/en_preparacion else `INVALID_TRANSITION`; R6 over every non-voided item; sets `estado: cancelado`, `motivoCancelacion`, voids every non-voided item with the same motivo (so total = 0, §14 no charge) keeping earlier item motivos; one audit row `orders.cancel` (entidad `orders`, antes {estado}, despues {estado: "cancelado"}, motivo). Catalog gains entities `orders`, `orderItems` and both actions with `motivoObligatorio: true`; `convex/audit.test.ts` S9 updated accordingly. `itemCobrado` lives in `_lib/cobros.ts` (false by default, `itemCobrado` key in `setCobrosOverrideForTest`).
- L13 (evidence, T4 RED): `convex/ordersAnulacion.test.ts` + updated `convex/audit.test.ts`: 13 failed / 22 passed (no `anularItem`/`cancelar` exports, catalog lacks the actions).
- L14 (evidence, T4 GREEN): worker implemented L12 with no deviation (constants in `orders.ts`); the new catalog entries broke 5 tests in `lib/auditoria/formato.test.ts` (labels missing), fixed by the parent adding Spanish labels in `bars/la-cautiva/copy.ts` ("Anuló un ítem de un pedido", "Canceló un pedido", "Pedidos", "Ítems de pedidos"). Full suite 570/570, `tsc -p convex` and eslint clean. Slice 3 = T4 (fedd477).
- L15 (evidence, T5): worker added `## 15. Implementación (backend)` to `docs/features/pedidos-core.md` (§1–14 untouched; §14 resolved there: sin cargo, total 0), aligned `docs/modelo-datos.md` orders/orderItems bullets, updated carta-admin R4/R5 notes; parent spot-checked the permission table against `convex/orders.ts`. Docs-only, no tests apply. Feature closes with this commit.
- L16 (pending, user): manual/human review of each financial and security scenario before enabling in production (`docs/testing.md`, riesgo alto); push/PR/merge are the user's decision. Native assess: reviewDue false (under budget) for slice 1; no Task Size high-risk item escalated.
