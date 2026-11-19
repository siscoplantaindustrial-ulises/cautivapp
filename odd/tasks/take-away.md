# Feature: take-away
Source spec: `docs/features/take-away.md` (Etapa 2 · Riesgo: medio). Depends on pedidos-core, cocina-y-barra, avisos.
Branch: `feature/take-away`, from `main` at 38cd640 (avisos merged).
Read everything until `## Log` before working.

## Specs
- S1 (§1): "Que un cliente pida para retirar desde el celular y el bar lo gestione desde el panel."
- S2 (§2): "Carrito desde la carta con variantes y notas."
- S3 (§2, §6): "Datos: nombre y teléfono (precargados si tiene cuenta)." / "Teléfono argentino válido; nombre 2–60 caracteres".
- S4 (§2, §6, §14, R1): "Retiro lo antes posible o en una franja dentro del horario de take away." / "franja dentro del horario y con la anticipación mínima" / "Fuera del horario o con take away pausado no se confirma un pedido." — per L2: the horario is a set of franjas per day of the week (a franja may end after midnight), editable from /panel; defaults "20 min preparación y 20 min anticipación", both editable from /panel; pickup franjas are offered "Cada 15 minutos". "Lo antes posible" = now + tiempo de preparación.
- S5 (§2, R2): "Pago al retirar en esta etapa; pago online se habilita con pagos-mercadopago." / "Con pago al retirar, el pedido entra a la cola al confirmarse y se cobra al entregar." — R3 ("Con pago online, el pedido entra a la cola cuando el pago queda aprobado.") is out of scope until pagos-mercadopago.
- S6 (§2, RF1, R4): "Seguimiento en el celular: recibido, aceptado, en preparación, listo para retirar." / "Armar carrito, confirmar y seguir el pedido sin cuenta, con un enlace propio." / "El enlace de seguimiento lleva un token aleatorio y solo muestra ese pedido." — per L3: a live tracking page only (no push to the customer), as in inthestreet: reactive query, honest ETA with orders ahead, the link saved in the browser.
- S7 (RF2): "El bar acepta o rechaza; el cliente ve el resultado al instante."
- S8 (§2, §7): "Panel: cola por estado con aviso sonoro; aceptar, rechazar con motivo, marcar entregado y cobrado." / "Público para pedir; `orders.read` y `orders.cancel` para el panel."
- S9 (§2): "Pausar y reanudar take away."
- S10 (§8): "`pendiente` → `aceptado` → `en_preparacion` → `listo` → `entregado`; `pendiente` → `cancelado` (rechazo del bar o del cliente antes de aceptar)."
- S11 (R5): "Un pedido no retirado al cierre del día queda marcado para revisión."
- S12 (R6, §13): "Límite de pedidos sin pagar por teléfono abiertos a la vez (por defecto 2), contra pedidos falsos." / "Pedidos falsos con pago al retirar."
- S13 (§9): "Producto agotado al confirmar: se indica cuál y se ofrece quitarlo."
- S14 (§10, §11): "Reglas con test; pedido de punta a punta probado con pago al retirar." / "Pedido con take away pausado → rechazado." / "Enlace de seguimiento de otro pedido con token alterado → no encontrado." / "Tercer pedido sin pagar con el mismo teléfono → rechazado."
- Out of scope (§3): "Envío a domicilio."

## Tasks
- [x] T1 — S4, S9: take-away settings (horario franjas per weekday, pausa, preparación, anticipación) in `configuracion`; pure rules (open now, pickup franjas every 15 min, past-midnight franjas, bar timezone); panel mutations/queries (`settings.manage` for horario and times, `orders.cancel` for pause). Route: inline. Commit: this T1 commit (see git log `feat(take-away): settings`)
- [ ] T2 — S3, S4, S5, S12, S13, S14: public order confirmation: `publicMutation` wrapper (+ wrapper coverage), `orders` fields for take-away (customer name/phone, optional customerId, pickup time, payment at pickup, random tracking token, `creadoPor` optional), validations, R1, R6, agotado error naming the product, "pedido nuevo" aviso. Risk: item 2 (new unauthenticated public mutation), item 3 (`orders.creadoPor` becomes optional for every consumer). Route: inline + gentle-ai-verify. Commit: —
- [ ] T3 — S6, S7, S10, S14: public tracking query by token (minimal fields, ETA, orders ahead) and customer cancel while `pendiente`. Route: inline. Commit: —
- [ ] T4 — S7, S8, S10, S11: panel backend: take-away queue by state, accept, reject with reason, mark delivered and charged; R5 end-of-day review flag (cron). Route: inline. Commit: —
- [ ] T5 — S2, S3, S4, S6, S13: customer UI: cart from the carta with variants and notes, checkout form (prefilled for accounts), pickup franja picker, confirm, tracking page with saved link. Route: decided at T5 (writer rule). Commit: —
- [ ] T6 — S8, S9, S4: panel UI: `/panel/pedidos` queue by state with sound, actions, pause/resume, take-away settings form. Route: decided at T5 (writer rule). Commit: —
- [ ] T7 — S14: docs, end-to-end check with pago al retirar, close log. Route: inline. Commit: —

## Log
- L1 (user): "avanzamos con take-away"
- L2 (user decisions): horario "Franjas por día de la semana (Recomendado)"; tiempos "20 min preparación y 20 min anticipación (Recomendado)" — "Los dos se pueden editar desde /panel"; franjas "Cada 15 minutos (Recomendado)".
- L3 (user): customer notification — "fijate como se implemento esa funcion en el repo inthestreet que se encuentra en Desktop/Repositorios/inthestreet". Evidence: inthestreet has no customer push/notification; the tracking page is a reactive Convex query with an honest ETA (orders ahead) and the reference saved in localStorage; its guessable codes and unauthenticated status mutations are not copied. Decision: tracking page only, live, unguessable token, minimal fields (no phone).
- L4 (parent decisions): pause/resume requires `orders.cancel` (panel permission per §7); horario and times require `settings.manage`. Pickup "lo antes posible" = now + preparación; a chosen franja must be ≥ now + anticipación and inside the horario.
- L5 (parent decisions, T1): settings live in `configuracion.takeAway` (optional; absent = no horario, so closed, with 20/20 minutes), read by `getTakeAway` so `getConfiguracion` is untouched. R1 applies to the confirmation instant: a franja is only offered and accepted while take away is open now and not paused. Franjas are on the 15-minute grid, `[now + anticipación, min(fin de franja, fin del día del bar))`. Minutes are integers 1–240. A franja with `hasta` ≤ `desde` ends the next calendar day; `desde` = `hasta` is invalid. Public `takeaway:estado` returns only `{ abierto, pausado, preparacionMinutos, franjas }`.
- L6 (evidence, T1): RED (module missing) → GREEN 25/25 (`convex/_lib/takeaway.test.ts`, `convex/takeaway.test.ts`); suite 678/678, typecheck, lint and `tsc -p convex` clean. `tiempo.ts` only exports `wallClock`/`wallToUtc` (no behavior change). Risk: none.
