# Feature: avisos
Source spec: `docs/features/avisos.md` (Etapa 2 · Riesgo: bajo). Depends on pedidos-core.
Branch: `feature/avisos`, from `main` after cocina-y-barra (PR #6) is merged.
Read everything until `## Log` before working.

## Specs
- S1 (§1): "Avisar a clientes y personal cuando algo cambia, aunque no tengan la app abierta."
- S2 (§2): "Push web (Android; iPhone con la app agregada a la pantalla de inicio)." — per L3: web-push with VAPID keys from env; service worker `public/sw.js` handles `push` and `notificationclick`.
- S3 (§2): REMOVED per L13 ("mail no se va a usar al final, quita todo lo relacionado a eso"): no email channel, no Resend.
- S4 (§2): "Personal: pedido nuevo, llamado de mesa, pago en revisión." — per L2: only "pedido nuevo" is wired now; recipients are active staff whose sectors include a sector of any item of the order (no sectors assigned = all sectors, as in cocina-y-barra S14). The other events (cliente: "pedido aceptado y listo, reserva confirmada, recordatorio de reserva"; personal: "llamado de mesa, pago en revisión"; dueño: "descuento cargado, diferencia de caja") are hooked by their own features through the same dispatch entry point.
- S5 (§2, RF2): "Preferencias por usuario." / "Cada evento elige canal según preferencias y suscripciones." — per L13/L14: push is the only channel; the preference is push on/off per user (on by default); an aviso is enqueued only when push is on and the user has at least one subscription.
- S6 (RF1): "Suscribirse y desuscribirse a push."
- S7 (R1): REMOVED per L13: no email fallback; without push available there is no aviso.
- S8 (R2, §11): "Un evento no genera dos avisos al mismo destinatario." / "Evento repetido → un solo aviso."
- S9 (R3): "Los envíos corren en actions programadas: nunca bloquean la mutación que los origina."
- S10 (R4, §11): "Un fallo de envío nunca revierte la operación de negocio." — per L13: example becomes "servicio push caído → el pedido queda igual y el envío se reintenta".
- S11 (R5): "El texto no incluye montos ni datos de otros comensales."
- S12 (§6): "Suscripciones push válidas" — per L13: "emails verificados" removed (no `users.emailVerificado`; `ensureUser` back to its previous behavior).
- S13 (§7): "Cada usuario sobre sus preferencias."
- S14 (§8): "Envío: `pendiente` → `enviado` o `fallido` (con hasta 3 reintentos)."
- S15 (§9): "Suscripción vencida: se elimina" — per L13: no fallback; if every device of the recipient expired, the aviso ends `fallido` without retries.
- S16 (§10): "Reglas con test; push recibido en Android" — per L13: "email recibido" removed.
- Out of scope (§3, §13): "WhatsApp y SMS." / "Entrega de push en iOS."

## Tasks
- [x] T1 — S5, S6, S12, S13: schema `pushSubscriptions`, `notificationPrefs`; mutations subscribe/unsubscribe push, get/set own preferences. Route: inline. Commit: d75cdd9
- [x] T2 — S7, S8, S9, S10, S12, S14, S15: `notificationDeliveries` + internal dispatch (dedup by event key and recipient, channel choice, scheduled send action with web-push and Resend, up to 3 retries, expired subscription removal and fallback); `users.emailVerificado`. Risk: item 2 (VAPID/Resend secrets), item 5 (new dependency web-push). Route: inline + gentle-ai-verify. Commit: d56fd31
- [x] T3 — S4, S8, S10, S11: hook "pedido nuevo" on order creation to staff of the items' sectors; text without amounts. Route: inline. Commit: cd40b3a
- [x] T4 — S2, S5, S6: service worker push/notificationclick handlers, subscribe button and channel preferences UI for the signed-in user; env vars in docs. Route: inline (sw + helpers) + gentle-ai-worker (card, after the context backstop). Commits: de60a82, 22b3928
- [x] T5 — S16: docs, manual verification (push on Android), close log. Route: inline. Commit: this closing commit
- [x] T6 — S3, S5, S7, S10, S12, S15, S16 (per L13): remove the email channel everywhere (Resend sender, email fallback, `canal`, `notificationPrefs.email`, `users.emailVerificado`, email UI toggle and copy, Resend env docs) and update `docs/features/avisos.md` to match. Route: gentle-ai-worker (context backstop). Commit: 0a1d27f

## Log
- L1 (user): "seguimos con la feat avisos"
- L2 (user decisions): scope "Base + 'pedido nuevo' al personal"; "pedido nuevo" goes to "Los del sector de los ítems"; preferences "Por canal"; Resend "Todavía no, usá sandbox".
- L3 (parent decisions): push via `web-push` in a Convex Node action (`"use node"`) with `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`/`VAPID_SUBJECT`; email via Resend HTTP API with `RESEND_API_KEY` and `AVISOS_FROM` (default `onboarding@resend.dev`); secrets only in env, never in the repo.
- L4 (evidence, T1): RED 12/12 failing → GREEN 12/12; suite 626/626, tsc and eslint clean. `wrapper-coverage` own-data check generalized to every `user`/`customer`-level function (now covers `avisos:*`).
- L5 (evidence, T2): RED 11/11 failing → GREEN 11/11; suite 637/637, tsc and eslint clean. gentle-ai-verify: S7, S8, S9, S10, S12, S14, S15 pass, no blockers (secrets only via `process.env` in `convex/avisosEnvio.ts`; all delivery functions internal; web-push 3.6.7 only in the `"use node"` action).
- L6 (slice boundary): T1+T2 = ~811 authored lines in 2 commits (T2 alone, high risk). Later tasks go in their own commits.
- L7 (parent decision, T3): "pedido nuevo" recipients are active members with effective permission `orders.prepare` whose `sectores` include a sector of a non-voided item (absent/empty = all sectors), as in cocina-y-barra S14. Aviso text: title "Pedido nuevo", body channel + item count, link `/cocina`; no amounts or item notes (R5).
- L8 (evidence, T3): RED 6/7 failing (the `agregarItems` no-aviso test pins unchanged behavior) → GREEN 7/7; suite 644/644, tsc and eslint clean; existing `orders:crear` tests unchanged and green.
- L9 (parent decision, T4): browser helpers in `lib/avisos/push.ts` (`claveServidor`, `datosSuscripcion`, `estadoSoporte`) and `push`/`notificationclick` handlers in `public/sw.js` (payload `{ titulo, cuerpo, url }`, icon `/icon`, focus an open app window or open a new one). The subscription/preferences card goes on `/cocina` and `/panel` (home), only for an active staff member (`useAcceso()` not null), since only staff receive avisos today; the customer card waits for the first customer event. The public key reaches the browser as `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (same value as Convex `VAPID_PUBLIC_KEY`). The service worker registers only in production builds, so in `next dev` the card reads "sin soporte".
- L10 (evidence, T4 part 1): RED helpers module missing + 4/5 sw tests failing → GREEN 14/14 (`lib/avisos/push.test.ts`, `lib/avisos/sw.test.ts`).
- L11 (evidence, T4 part 2): worker built `components/avisos/preferencias-avisos.tsx` (+ `TextosAvisos` copy) on `/cocina` and `/panel`; no component test harness, so no RED; tsc, eslint, vitest 658/658 and `npm run build` (/cocina and /panel prerender) pass. e2e skipped: without Clerk the card renders nothing.
- L12 (evidence, T5): env vars documented in `docs/entornos.md`; final suite 658/658, typecheck and lint clean. Pending: manual S16 check (push received on Android, email received) by the owner.
- L13 (user): "mail no se va a usar al final, quita todo lo relacionado a eso"
- L14 (parent decision, T6): keep "Preferencias por usuario" as a single push on/off toggle; drop the `canal` field from `notificationDeliveries` (push only); revert `ensureUser`/`users.emailVerificado` from T2; `docs/arquitectura.md` keeps Resend for other features (recibos, confirmaciones) and is not touched.
- L15 (evidence, T6): worker removed the email channel (`marcarVencido` replaces `pasarAEmail`; prefs `{ push }`; schema without `canal`, `notificationPrefs.email`, `users.emailVerificado`); `convex/users.ts` identical to d75cdd9; vitest 653/653, typecheck, lint and build pass; `git grep` for resend/email in avisos code and docs returns nothing. RED not applicable (removal: tests narrowed).
- L16 (user): "funciona todo, commit push y merge asi cerramos por hoy"
- L17 (evidence, T5): owner ran orders:crear in the dev deployment and received the push (S16); stale users.emailVerificado field removed from dev data by the owner. Feature closed.
