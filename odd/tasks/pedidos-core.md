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
- [ ] T1 — S4, S8, S11, S12, S20, S21 (15 % case), S22: pure `allocate` and order totals (`convex/_lib/allocate.ts`, `convex/_lib/totales.ts`) with the fixed financial cases. Route: inline. Commit: —
- [ ] T2 — S1, S2, S3, S6, S9, S10, S15, S16, S19, S21 (price payload, later price change), S24: schema `orders`/`orderItems`, `orders:crear`, real `productoTieneVentas`. Route: inline. Commit: —
- [ ] T3 — S7, S8, S17, S18, S21 (invalid transition): add items, order/item transitions with permissions, read queries (with totals; kitchen view without amounts). Route: inline. Commit: —
- [ ] T4 — S5, S13, S14, S21 (paid item), S23: void item / cancel order with motivo + audit, `itemCobrado` hook. Route: inline. Commit: —
- [ ] T5 — docs: implementation notes in `docs/features/pedidos-core.md`, `docs/modelo-datos.md`, carta-admin R4 note. Route: inline. Commit: —

## Log
- L1 (user): "continua con la feat pedidos-core"
- L2 (user decision): descuentos — "Solo funciones puras (recomendado)": `allocate` and totals take discounts as a parameter; orders have 0 discounts until descuentos-puntuales adds the table.
- L3 (user decision): cobros/R6 — "Punto de conexión, como ventas (recomendado)": `itemCobrado` returns false and cobrado = 0 until payments exist; R6 is tested with a test override, like `productoTieneVentas`.
- L4 (user): "dale si" — accepting "Sin sessionId por ahora": a `mesa` order accepts new items while it is not `listo`, `entregado` or `cancelado`; mesas-y-sesiones adds `sessionId: v.optional(v.id("tableSessions"))` later.
- L5 (user decision): "Solo personal con orders.create (recomendado)": staff `authMutation`; customers/public enter through take-away and viandas reusing the same core.
- L6 (parent decision): totals are computed on read from items (no stored totals) so there is one source of truth; `retiroEn`/`formaDePagoElegida`/`customerId` arrive with their channel features as optional fields.
