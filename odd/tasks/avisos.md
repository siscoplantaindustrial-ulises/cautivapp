# Feature: avisos
Source spec: `docs/features/avisos.md` (Etapa 2 · Riesgo: bajo). Depends on pedidos-core.
Branch: `feature/avisos`, from `main` after cocina-y-barra (PR #6) is merged.
Read everything until `## Log` before working.

## Specs
- S1 (§1): "Avisar a clientes y personal cuando algo cambia, aunque no tengan la app abierta."
- S2 (§2): "Push web (Android; iPhone con la app agregada a la pantalla de inicio)." — per L3: web-push with VAPID keys from env; service worker `public/sw.js` handles `push` and `notificationclick`.
- S3 (§2): "Email con Resend como respaldo." — per L3: Resend sandbox sender `onboarding@resend.dev` until the owner sets key and domain; tests mock the senders.
- S4 (§2): "Personal: pedido nuevo, llamado de mesa, pago en revisión." — per L2: only "pedido nuevo" is wired now; recipients are active staff whose sectors include a sector of any item of the order (no sectors assigned = all sectors, as in cocina-y-barra S14). The other events (cliente: "pedido aceptado y listo, reserva confirmada, recordatorio de reserva"; personal: "llamado de mesa, pago en revisión"; dueño: "descuento cargado, diferencia de caja") are hooked by their own features through the same dispatch entry point.
- S5 (§2, RF2): "Preferencias por usuario." / "Cada evento elige canal según preferencias y suscripciones." — per L2: preferences per channel (push on/off, email on/off), both on by default.
- S6 (RF1): "Suscribirse y desuscribirse a push."
- S7 (R1): "Sin push disponible, el aviso al cliente sale por email si hay email."
- S8 (R2, §11): "Un evento no genera dos avisos al mismo destinatario." / "Evento repetido → un solo aviso."
- S9 (R3): "Los envíos corren en actions programadas: nunca bloquean la mutación que los origina."
- S10 (R4, §11): "Un fallo de envío nunca revierte la operación de negocio." / "Resend caído → el pedido queda listo igual y el envío se reintenta."
- S11 (R5): "El texto no incluye montos ni datos de otros comensales."
- S12 (§6): "Suscripciones push válidas; emails verificados."
- S13 (§7): "Cada usuario sobre sus preferencias."
- S14 (§8): "Envío: `pendiente` → `enviado` o `fallido` (con hasta 3 reintentos)."
- S15 (§9): "Suscripción vencida: se elimina y se usa el respaldo."
- S16 (§10): "Reglas con test; push recibido en Android y email recibido."
- Out of scope (§3, §13): "WhatsApp y SMS." / "Entrega de push en iOS."

## Tasks
- [ ] T1 — S5, S6, S12, S13: schema `pushSubscriptions`, `notificationPrefs`; mutations subscribe/unsubscribe push, get/set own preferences. Route: inline.
- [ ] T2 — S7, S8, S9, S10, S14, S15: `notificationDeliveries` + internal dispatch (dedup by event key and recipient, channel choice, scheduled send action with web-push and Resend, up to 3 retries, expired subscription removal and fallback). Risk: item 2 (VAPID/Resend secrets), item 5 (new dependency web-push). Route: inline + gentle-ai-verify.
- [ ] T3 — S4, S8, S10, S11: hook "pedido nuevo" on order creation to staff of the items' sectors; text without amounts. Route: inline.
- [ ] T4 — S2, S5, S6: service worker push/notificationclick handlers, subscribe button and channel preferences UI for the signed-in user; env vars in docs. Route: inline.
- [ ] T5 — S16: docs, manual verification (push on Android, email received), close log. Route: inline.

## Log
- L1 (user): "seguimos con la feat avisos"
- L2 (user decisions): scope "Base + 'pedido nuevo' al personal"; "pedido nuevo" goes to "Los del sector de los ítems"; preferences "Por canal"; Resend "Todavía no, usá sandbox".
- L3 (parent decisions): push via `web-push` in a Convex Node action (`"use node"`) with `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`/`VAPID_SUBJECT`; email via Resend HTTP API with `RESEND_API_KEY` and `AVISOS_FROM` (default `onboarding@resend.dev`); secrets only in env, never in the repo.
