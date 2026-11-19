# Feature: pagos-mercadopago
Source spec: `docs/features/pagos-mercadopago.md` (Etapa 3 · Riesgo: alto). Depends on pedidos-core, auditoria, avisos. ADR-004 (pagos).
Branch: `feature/pagos-mercadopago`, from `main` at 7496c1c (viandas merged).
Read everything until `## Log` before working.

## Specs
- S1 (§1): "Cobrar online con Mercado Pago sin cobrar de más, sin duplicar y sin perder cobros."
- S2 (§2): "Prueba técnica previa: preferencia + webhook en HTTP action de Convex + consulta de pago." — the live part waits for credentials (L3).
- S3 (§2, RF1, §7): "Crear preferencia de Checkout Pro con monto del servidor y `external_reference` propia." / "Iniciar pago y redirigir a Checkout Pro." / "Público para iniciar el propio pago".
- S4 (§2, R1, R3, R4, R5): "Webhook: validar firma, guardar evento, consultar el pago, verificar monto, moneda, referencia." / "Un pago queda `approved` solo tras consultar su estado en la API a partir del webhook." / "El mismo id de pago procesado dos veces no crea efectos dobles." / "Webhook con firma inválida: rechazado y registrado." / "Monto, moneda o referencia que no coinciden: el pago queda en revisión y se avisa al dueño."
- S5 (RF2, R2): "Mostrar "procesando" al volver, y el resultado real cuando llega." / "La URL de retorno nunca cambia el estado de un pago."
- S6 (§2, RF3, R8, §7): "Pagos manuales: efectivo y transferencia al alias, registrados por el personal." / "Registrar pago manual." / "Un pago manual registra quién lo cargó y el medio; no es una confirmación externa." / "`payments.register` para manuales" — per L2: "Entregar y cobrar" creates the manual payment (asks the medio); `cobradoEn` becomes derived.
- S7 (§2, RF4, R7, §7): "Devoluciones totales y parciales desde el panel." / "Devolver total o parcialmente con motivo." / "La suma devuelta nunca supera lo cobrado; la devolución referencia el pago y no lo borra." / "`payments.refund` para devoluciones."
- S8 (§2, §9): "Conciliación: tarea programada que reconsulta pagos pendientes y procesa eventos fallidos." / "Mercado Pago no responde: el pago queda pendiente y la conciliación lo reintenta. Al cliente se le ofrece pagar en el local."
- S9 (§2): "Habilitar pago online en take-away y viandas." — per L2: an online order stays out of the kitchen queue until its payment is `approved`; if no payment is approved within 30 minutes the attempt expires and the order is cancelled with a motivo.
- S10 (§2, §14): "Credenciales de Mercado Pago por despliegue (una cuenta por bar, a nombre del dueño)." — per L2: Convex deployment env vars (`MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`), set by the owner, never in the repo.
- S11 (§6): "Monto > 0; idempotencyKey por intento; firma del webhook."
- S12 (§8, R6): "`created` → `pending` → `processing` → `approved` | `rejected`; `pending` → `expired` | `cancelled`; `approved` → `partially_refunded` → `refunded`. Ninguna otra." / "Un pago aprobado no vuelve a pendiente."
- S13 (§10, §11): "Reglas y transiciones con test; probado con credenciales de prueba: aprobado, rechazado, pendiente, devolución parcial y total." / "Webhook duplicado → un solo movimiento." / "Webhook con monto distinto → en revisión." / "Retorno con `status=approved` en la URL sin webhook → sigue pendiente." / "Devolución mayor a lo cobrado → rechazada." / "Webhook llega antes que el retorno del usuario."

## Tasks
- [x] T1 (S1, S11, S12, S7 domain) — schema `payments`/`refunds`/`webhookEvents`, closed state machine and money rules as a pure module (audit entries move to the tasks that audit). Route: inline + independent verify (pass). Commit: 4037ffb, follow-up in the T2 commit.
- [x] T2 (S2, S4 signature, S10) — `webhookAction` wrapper + coverage guard, `convex/http.ts` webhook route, signature check, Mercado Pago API client (preference, payment, refund). Route: inline. Commit: see T2 commit (feat(pagos): signed Mercado Pago webhook endpoint and API client).
- [ ] T3 (S4, S13) — webhook processing: record event, idempotent by payment id, query the API, verify amount/currency/reference, revisión + aviso al dueño. Route: inline. Commit: —
- [ ] T4 (S3, S5, S8 fallback, S9) — online payment in take-away and viandas: start payment, out of queue until approved, "procesando" return page, 30-minute expiry. Route: inline. Commit: —
- [ ] T5 (S6) — manual payments from "entregar y cobrar"; `cobros.ts` reads real payments. Route: inline. Commit: —
- [ ] T6 (S7) — refunds total/partial with motivo from the panel. Route: inline. Commit: —
- [ ] T7 (S8) — reconciliation cron: re-query pending payments, reprocess failed events, expire attempts. Route: inline. Commit: —
- [ ] T8 (S2, S10, S13 manual) — docs (`entornos.md`, ADR notes) and live test with Mercado Pago test credentials. Route: inline. Blocked on credentials (L3). Commit: —

## Log
- L1 (user): "vamos con la feat pagos-mercadopago. es de riesgo alto"
- L2 (user, answers to the proposal): credentials → "Variables de entorno de Convex (recomendado)"; unpaid order → "Fuera de la cola; vence y se cancela (recomendado)" (no payment approved within 30 min → expires, order cancelled with motivo); manual payment → "Entregar y cobrar crea un pago manual (recomendado)" (asks medio efectivo/transferencia, row in `payments` with who loaded it, `cobradoEn` derived).
- L3 (user): "el plan esta aprobado por mi parte, seguimos con eso, lo que si las credenciales no voy a tenerlas hasta mañana, por lo que esa parte (importante xd) quedara pendiente hasta que te pueda pasar lo que necesitas" — the original T1 spike is split: code now, live check in T8 once credentials exist.
- L4 (decisions, T1): D1 `approved → refunded` is allowed for a total refund (RF4); a total refund through `partially_refunded` would invent a step. D2 rows created already settled (manual payments `approved`; a verified approval on a closed attempt) start at that state; S12 governs every later change, and inserts may only use `created` or `approved`. D3 "en revisión" (R5) is a `revision` flag (`motivo`, `en`) orthogonal to `estado`, since §8 states are closed. D4 an MP status with no valid path (e.g. `cancelled` on `processing`, `refunded`/`charged_back`, anything after `approved`) never moves the state: it flags `revision`.
- L6 (decisions, T2): signature per the official sdk-php `WebhookSignatureValidator` (checked 2026-11-20): manifest `id:<data.id lowercased>;request-id:<x-request-id>;ts:<ts>;` omitting missing pairs, HMAC-SHA256 hex in `v1`; no clock tolerance (a replay only re-queries the API). D5 the webhook URL `https://<deployment>.convex.site/mercadopago/webhook` is configured in the Mercado Pago panel (Webhooks → Pagos) and preferences carry no `notification_url`, so unsigned IPN calls never arrive; any unsigned call is rejected (401) and recorded. Payload stored capped at 4000 chars. MP answers 200/401 only; processing is asynchronous (T3).
- L5 (verify T1): pass for S11, S12, S7 domain; advisory fixed: `assertDevolucion` fails closed (INTERNAL) on non-integer totals.
