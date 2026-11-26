# pago-en-mesa

Diners pay the table from their phone, in full, in equal parts or by amount, with Mercado Pago and an optional tip, without ever overpaying; the waiter registers cash or transfer payments. Session-level payments and balance holds replace the ADR-009 "one payment per order, whole saldo" model.
Branch `feature/pago-en-mesa` from main 20ac7ce. Product spec: `docs/features/pago-en-mesa.md`. Code map: L3. Owner decisions: L2. Agent decisions: L4.

## Specs

- S1. Objetivo: "Que la mesa se pague desde el celular, completa, en partes iguales o por monto, sin cobrar de más." RF1 "Elegir forma, ver el monto calculado, sumar propina y pagar." Alcance: "Pagar todo, partes iguales o un monto, con Mercado Pago."
- S2. R1 "El monto lo calcula el servidor según la forma elegida; el cliente solo elige forma, partes o monto."
- S3. R2 "Partes iguales: saldo dividido por participantes con `allocate`; cada parte pagada se descuenta del saldo." Owner decision (L2): the first diner who picks partes iguales fixes the split for the table ("La mesa queda 'dividida en 3'; cada uno paga 'una parte' y ve 'faltan 2 de 3'. Se puede cambiar mientras no se haya pagado ninguna parte."). Validation (§6): "Participantes 2–30". Scenario: "$10.000 entre 3 → 3.333,34 + 3.333,33 + 3.333,33."
- S4. R3 "Un monto libre debe ser > 0 y ≤ saldo disponible (saldo − reservas activas)."
- S5. R4 "Iniciar un pago crea una reserva de saldo; dos pagos simultáneos nunca reservan más que el saldo." Alcance: "Reservas de saldo durante el pago en curso (`balanceHolds`)." States (§8): "Reserva: `activa` → `consumida` | `liberada`." Scenario: "Dos personas pagan el saldo completo a la vez → una reserva, la otra recibe el saldo restante."
- S6. R5 "Una reserva no se libera por tiempo sin consultar antes el estado real del pago (ADR-004)." Scenario: "Reserva vencida con pago todavía en proceso → se consulta antes de liberar."
- S7. R6 "Un pago aprobado después de liberada su reserva se acepta si hay saldo; si genera excedente, queda en revisión con aviso al dueño." Scenario: "Pago tardío con excedente → en revisión."
- S8. R7 "La propina va aparte: no reduce saldo ni suma puntos." Alcance: "Propina opcional: porcentajes sugeridos o monto libre." Owner decision (L2): suggested percentages "0, 10 y 15 % + monto libre". Validation (§6): "propina ≥ 0 y ≤ 100 % del monto."
- S9. R9 "La suma de pagos aprobados nunca supera el total exigible." Acceptance (§10): "Reglas con test; pruebas financieras de `docs/testing.md` en verde." (Invariant: consumo − descuentos = cobrado − devuelto + en proceso + saldo.)
- S10. RF3 "El mozo registra cobros manuales." Alcance: "Cobro en efectivo o transferencia registrado por el mozo." R8 "Cobro manual: idempotente, requiere caja abierta, registra quién lo cargó." Permission (§7): "`payments.register` para manuales." Scenario: "Efectivo doble toque → un solo cobro." The "requiere caja abierta" part is deferred while caja-diaria is paused (roadmap decision, L4).
- S11. Correcting a manual payment (owner decision L2): "Encargado o dueño, con motivo" — "Anula el cobro con un motivo obligatorio y queda auditado; el mozo no puede anular."
- S12. RF2 "Ver al instante cuánto falta." Alcance: "Cierre de la mesa cuando el saldo llega a cero." Owner decision (L2): "Queda 'pagada' y el mozo la cierra" — "Se marca pagada, pero sigue abierta por si piden algo más; el mozo la cierra con un toque."
- S13. Error handling (§9): "Saldo cambió mientras elegía: se recalcula y se pide confirmar el nuevo monto."
- S14. Permissions (§7): "Comensal con acceso". Out of scope (§3): "Pago por ítems (pago-por-items)."

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 | S2-S5, S9, S12-S14 backend core: ADR-010 session-level payments, `balanceHolds`, table split state, quote API, saldo/en proceso with holds in the live bill, discount guard, "pagada" derivation and R10, financial invariant tests | gentle-ai-worker; Risk: items 1, 3, 4 → independent verify | |
| T2 | S1, S5-S9 Mercado Pago for the table: diner starts a payment (hold + MP intent), approval consumes the hold, expiry checks MP before releasing, late approval with surplus → revision + owner aviso | gentle-ai-worker; Risk: items 3, 4 → independent verify | |
| T3 | S10, S11 manual payments: idempotent cash/transfer (partial or full, optional tip, registradoPor) replacing `comandas:cobrar`; annulment by encargado/dueño with motivo, audited | gentle-ai-worker; Risk: items 2, 3 → independent verify | |
| T4 | S1, S3, S4, S8, S12, S13 diner UI: Pagar in Mi mesa (forma, partes, monto, propina 0/10/15/libre, confirm recalculated amount, falta al instante) | gentle-ai-worker | |
| T5 | S10-S12 waiter UI: partial cobros, en proceso/reservas visible, anular, "pagada" badge with Cerrar | gentle-ai-worker | |
| T6 | Docs sweep: spec §14 decisions, ADR links, features README status | gentle-ai-worker | |

## Log

- L1 (owner, 26/11/2026): "buen dia señorrr, a laburar, arrancamos hoy con la feat pago-en-mesa. vamos que falta menos para terminar!!!"
- L2 (owner decisions, 26/11/2026): partes iguales "La fija el primero, el resto la ve"; propina "0, 10 y 15 % + monto libre"; corregir cobro "Encargado o dueño, con motivo"; cierre "Queda 'pagada' y el mozo la cierra".
- L3 (code map, explorer 26/11/2026):
  - `payments` (`convex/schema.ts:529`) has only `orderId`, no `sessionId`; no `balanceHolds` table; `tableSessions` at `schema.ts:166`. Payment states and closed `TRANSICIONES`/`CODIGOS_REVISION` in `convex/_lib/pagos.ts`.
  - Online MP: `iniciarPagoOnline` (`convex/_lib/pagosOrden.ts:~113`, tied to take-away/viandas via `esperaPago`, `montoDelPedido`), `convex/pagosOnline.ts` (`crearOrden`, consults MP before expiring at 124-137), webhook `convex/pagosWebhook.ts` → `convex/pagosProceso.ts` → `aplicarPago`/`aprobadoAparte`/`marcarRevision` (`convex/_lib/pagosProceso.ts`), `onPagoAprobado` (`pagosOrden.ts:~195`), reconciliation cron `convex/conciliacion.ts` + `convex/_lib/conciliacion.ts`, `vencerIntento` (`pagosOrden.ts:225`).
  - Live bill: `cuentaConPedidos` (`convex/_lib/cuenta.ts:~54`), `enProcesoDelPedido`/`pedidoCobrado` (`convex/_lib/cobros.ts`); manual `cobrarSesion` (`pagosOrden.ts:309`) via `comandas:cobrar` (`convex/comandas.ts:114`); R10 in `convex/mesas.ts:~66-76` with `tieneSaldoPendiente` (`convex/_lib/mesas.ts:85`).
  - Discounts: `convex/_lib/descuentos.ts` (`pedidosCobrados` uses `pedidoCobrado`, which ignores pending/processing).
  - Helpers: `allocate` (`convex/_lib/allocate.ts:14`, centavos), audit catalog `convex/_lib/auditCatalog.ts:55-62`, permissions `convex/_lib/permissions.ts`, private `avisarDuenos` (`convex/_lib/pagosProceso.ts:36`) and a second `duenos` in `convex/descuentos.ts:144-171`, `encolarAviso` (`convex/_lib/avisos.ts`).
  - UI: diner `components/mesa-comensal/mi-mesa.tsx`, `components/cuenta/ticket-cuenta.tsx`, `lib/cuenta/cuenta.ts`, `app/(comensal)/cuenta/page.tsx`, `bars/la-cautiva/textos-cuenta.ts`; waiter `components/comandas/pantalla-mesa.tsx:145` `CuentaMesa`, `components/cuenta/cobrar-mesa.tsx`.
  - Tests: `convex/*.test.ts` (vitest edge-runtime + convex-test, fixtures in `convex/_test/`); references `convex/cobroMesa.test.ts`, `cuenta.test.ts`, `pagosProceso.test.ts`, `pagosOnline.test.ts`; financial tests `docs/testing.md:32-44`.
  - Shared with take-away/viandas: all of `pagosOrden.ts`, `aplicarPago`/`aprobadoAparte`, receipts, `cobros.ts`, `conciliacion.ts`, refunds (`devoluciones.ts`, by `orderId`), `webhookEvents`.
- L4 (agent decisions, 26/11/2026):
  - Payments become session-level for mesa: a mesa payment links to its table session; per-order coverage (used by `pedidoCobrado`, items `pagado`, discounts, refunds, receipts) is derived, not stored by hand, so take-away/viandas behavior stays unchanged. T1 records the model in ADR-010 (amends ADR-009).
  - Equal parts store only the number of parts and how many were paid: each part = `allocate(saldo restante, partes restantes)`, so $10.000/3 pays 3.333,34, then 3.333,33, then 3.333,33, and new comandas are absorbed by the remaining parts. The split can change only while no part is paid or in progress.
  - Applying or voiding a discount is rejected while the session has an active hold or a payment in progress (closes the descuentos advisory: `pedidoCobrado` ignores in-flight payments).
  - "Pagada" is derived: saldo 0 and nothing in progress. Closing a table with an active hold or payment in progress is rejected; R10 (motivo when saldo > 0) stays.
  - Tip is stored apart from the amount on the payment; MP charges monto + propina; manual payments may also carry a tip under the same rule.
  - R8 "requiere caja abierta" is not built while caja-diaria is paused (roadmap: "leave out its caja part while caja is paused"); it returns with caja-diaria.
