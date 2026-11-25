# descuentos-puntuales

A waiter applies the discount the owner tells them, either on the whole bill of a table session or on one item, with a mandatory reason and an "authorized by" user. Every discount is audited, the owner gets an aviso, and diners see it live. An optional per-role limit (off by default) sends over-limit discounts to approval.
Branch `feature/descuentos-puntuales` from main 01df92e. Product spec: `docs/features/descuentos-puntuales.md`. Code map: L4.

## Specs

- S1. Alcance: "Descuento por porcentaje o monto sobre la cuenta de la sesión o un ítem." The waiter chooses the target when loading it (L2): "elegir al momento de hacer el descuento, quizas un dia las empanadas tienen descuento por x motivo entonces solo aplicaria a ese producto, pero quizas va el hermano del dueño y le hace un descuento por familia entonces iria al general de la cuenta". So the target is either `sesion` (the whole bill) or `item` (one bill line, e.g. the empanadas).
- S2. RF1 "Cargar, ver y anular un descuento antes del pago de lo afectado." Permission: `discounts.apply` (already in `convex/_lib/catalog.ts`). States (§8): "`aplicado` | `pendiente_aprobacion` → `aplicado` | `rechazado`; `aplicado` → `anulado` antes del pago." Only `aplicado` discounts count in totals.
- S3. R1 "Motivo y autorizado por obligatorios; se audita." "Autorizado por" is chosen from a list of users (L2: "Elegir de una lista de usuarios"). The list holds the bar's active users who can authorize discounts: a new permission `discounts.approve` (dueño has all permissions; also give it to the default role `encargado`). Audit actions: apply, void, approve and reject, each with Spanish labels.
- S4. R3 "No se descuenta lo ya pagado." Error handling (§9): "Ítem ya pagado: se indica y no se aplica." A whole-bill discount applies only to the unpaid items; if nothing is unpaid it is rejected. Test scenario: "15 % sobre una cuenta con un ítem ya pagado → solo sobre lo pendiente." A discount can't be voided once any item it affects is paid.
- S5. R4 "El descuento se reparte entre los ítems afectados con `allocate`." The split is computed, not stored by hand (docs/modelo-datos.md). Per-order balances (used by `cobrarSesion`) include each order's share, so the invariant "Consumo − descuentos = pagado + en proceso + saldo, siempre." still holds. Discounts never take an item or the bill below 0.
- S6. R5 "Idempotente: el mismo envío no aplica dos veces." Test scenario: "Doble envío → un descuento."
- S7. Validaciones (§6): "Porcentaje 1–100; monto ≤ lo afectado."
- S8. Aviso: "Aviso al dueño de cada descuento." Acceptance (§10): "Reglas con test; dueño recibe el aviso." Follow avisos rules (`docs/features/avisos.md`, e.g. its R5 on what an aviso body may contain).
- S9. RF2 "El comensal lo ve al instante en su cuenta." Mi mesa and the waiter's bill show the discounts line and mark which items have a discount.
- S10. R2 "Si el límite del rol está activo y se supera, el descuento queda pendiente hasta que lo apruebe un usuario con permiso." "Límite por rol configurable, apagado por defecto." Build it complete but off (L2: "Sí, completo pero apagado"): per-role limit configuration, the `pendiente_aprobacion` state, and a screen where users with `discounts.approve` approve or reject. A pending discount does not count in totals and the approver gets an aviso.
- S11. Out of this feature: R6 (beneficio del anfitrión) waits for reservas (L2: "Dejarlo para reservas"). Promos automáticas stay in promos.

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 | S1-S9 backend: `discounts` table, apply/void/list API, totals and per-order balances, audit, owner aviso, authorizers list, `discounts.approve`; docs | gentle-ai-worker; Risk: items 2, 3 → independent verify | |
| T2 | S10 backend: per-role limits in configuracion (off), `pendiente_aprobacion`, approve/reject API, approver aviso; docs | gentle-ai-worker; Risk: item 2 → independent verify | |
| T3 | S1-S4, S7, S10 waiter UI: Descuento on the bill and per item, form (tipo, valor, motivo, autorizado por), list with anular, pending state | gentle-ai-worker | |
| T4 | S9 diner and ticket UI: discounts line and per-item mark in Mi mesa and the waiter's ticket | gentle-ai-worker | |
| T5 | S10 panel UI: approvals screen and per-role limits config; final docs sweep | gentle-ai-worker | |

Delivery: forecast well over 400 authored lines (T1 alone is likely about 600). Strategy `ask-on-risk`. Each task is its own commit; T1 and T2 are separate high-risk commits.

## Log

- L1 (26/11/2026, owner, verbatim): "vamos con la feat descuentos-puntuales"
- L2 (26/11/2026, owner answers): R6 anfitrión: "Dejarlo para reservas". Límite por rol: "Sí, completo pero apagado". Autorizado por: "Elegir de una lista de usuarios". Sobre qué: "elegir al momento de hacer el descuento, quizas un dia las empanadas tienen descuento por x motivo entonces solo aplicaria a ese producto, pero quizas va el hermano del dueño y le hace un descuento por familia entonces iria al general de la cuenta".
- L3 (agent): technical decisions. An `item` discount targets one bill line (one `orderItems` row). The authorizer list is the users with the new `discounts.approve`, so the person who authorizes and the person who approves over-limit discounts have the same permission. Payments stay per order (ADR-009), so a whole-bill discount is split across the unpaid items and each order's balance carries its share.
- L4 (agent, explorer map): totals in `convex/_lib/totales.ts` (`calcularTotales`, `repartirDescuento`), `convex/_lib/allocate.ts`; the bill in `convex/_lib/cuenta.ts` (`cuentaConPedidos` passes `descuentos: []` at :89, per-order `SaldoPedido` at :68-74), used by `mesas:cuenta` and `comandas:cuenta`; `orders:obtener` passes `[]` at `convex/orders.ts:188`. Paid status: `convex/_lib/cobros.ts`. Permissions: `convex/_lib/catalog.ts`, `_lib/permissions.ts`; user list pattern `atiendenLlamados` in `_lib/llamados.ts:55`. Audit: `_lib/auditCatalog.ts`, `_lib/audit.ts`, labels in `bars/la-cautiva/copy.ts`. Avisos: `encolarAviso` in `_lib/avisos.ts:52`. Idempotency pattern: `comandas.ts:enviar` clave. Config: `_lib/configuracion.ts`. Waiter UI: `components/comandas/pantalla-mesa.tsx` (`CuentaMesa`, `ItemsMesa`). Diner UI: `components/mesa-comensal/mi-mesa.tsx`, `components/cuenta/ticket-cuenta.tsx`, `lib/cuenta/cuenta.ts`. Tests: `npm test` (vitest), `npm run typecheck`. Coverage lists in `convex/_test/coverage.helper.ts`.
