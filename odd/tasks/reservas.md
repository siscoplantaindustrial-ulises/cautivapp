# reservas

Diners book a table without an account (name and phone) and manage it with their own link. The bar sets fixed franjas per weekday with a cupo in people, the panel keeps the agenda, and a reservation is linked to the table session when the party arrives, which unlocks the anfitrión benefit deferred from descuentos-puntuales R6.
Branch `feature/reservas` from main 01a3108. Product spec: `docs/features/reservas.md`. Owner decisions: L2. Agent decisions: L3.

## Specs

- S1. Goal and form. Objetivo: "Que los clientes reserven mesa y el bar administre cupos sin sobrevender." Alcance: "Formulario: fecha, franja, personas, nombre, teléfono, observaciones." Validaciones: "Personas 1–40; fecha futura dentro de la ventana configurada (por defecto 30 días); teléfono válido." Owner (L2): "No: nombre y teléfono, y gestiona con un enlace propio"; "Ventana para reservar (días hacia adelante)": 30. Permisos: "Público para reservar; `reservations.manage` para el panel."
- S2. Franjas and cupo. Alcance: "Cupos por franja configurables por día." Owner (L2): "Franjas fijas por día de la semana (ej. 20:00, 21:30, 23:00), configurables"; cupo: "Personas (ej. 40 por franja)"; "Pantalla mínima en el panel de Reservas" for franjas and cupos.
- S3. Confirmation and cupo rules. Alcance: "Confirmación automática si hay cupo, o manual si el bar lo prefiere." Owner (L2): "Siempre automática si hay cupo". R1: "Una reserva confirmada ocupa cupo; cancelarla lo libera." R2: "Dos reservas simultáneas nunca superan el cupo de la franja." Errores: "Sin cupo: se ofrecen las franjas cercanas con lugar." Escenarios: "Dos reservas simultáneas por el último lugar → una." "Cancelar libera cupo."
- S4. Own link. RF1: "Reservar, ver y cancelar con un enlace propio." Owner (L2): "Puede cancelar con su enlace hasta la hora de la reserva".
- S5. Fake reservations. Riesgos: "Reservas falsas: límite por teléfono." Owner (L2): "Reservas activas máximas por teléfono (anti reservas falsas)": 2.
- S6. Panel agenda. Alcance: "Agenda en el panel; asociar la reserva al abrir la mesa." RF2: "El panel confirma, rechaza, marca llegada o no presentada." Owner (L2): "El encargado también puede cargar reservas que llegan por teléfono": yes.
- S7. Arrival tolerance. R4: "Una reserva no presentada pasada la tolerancia queda como `no_presentada` y libera cupo." Owner (L2): "Tolerancia de llegada (minutos)": 15; "Vencida la tolerancia, la reserva pasa a no presentada": "Sola (libera el cupo)".
- S8. States. "`pendiente` → `confirmada` | `rechazada`; `confirmada` → `cancelada` | `finalizada` | `no_presentada`; `pendiente` → `cancelada`."
- S9. Notifications. Alcance: "Recordatorio el día de la reserva." Criterios: "Reglas con test; recordatorio recibido." Owner (L2): "Push (avisos) si el cliente lo aceptó; sin push no hay recordatorio"; "Push al encargado cuando entra una reserva pendiente": yes. avisos.md: "Cliente: pedido aceptado y listo, reserva confirmada, recordatorio de reserva."
- S10. Anfitrión. Alcance: "Indicación de que en grupos de 5 o más el anfitrión no paga lo suyo." R3: "El beneficio del anfitrión requiere una reserva asociada a la sesión (ver descuentos-puntuales)." descuentos-puntuales R6: "Anfitrión: solo si la sesión tiene reserva y el mozo confirma 5 o más presentes; sus ítems marcados quedan bonificados al 100 %, sin tope, también en noches de show; una vez por sesión." Scenario there: 4 presentes → rechazado; 5 → aplicado; second attempt → rechazado. Owner (L2): "El anfitrión es quien reservó; el mozo confirma los presentes y marca sus ítems".
- S11. Out of scope: "Seña o pago anticipado. Venta de entradas para shows."

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 | S1-S5, S7, S8 | Backend core: schema (`reservations`, `configuracion.reservas`), public availability/create/view/cancel by token, phone limit, atomic cupo, staff create and agenda queries, mark arrival, automatic no-show, config mutation. ADR-012. gentle-ai-worker. Risk: item 4 (concurrent cupo), item 2 (public token access) | T1 commit (verified, L4) |
| T2 | S2, S6, S7 | Panel UI: `/panel/reservas` agenda by day, staff booking form, mark arrival / no-show / cancel, minimal franjas+cupo+settings screen, nav enabled, panel counter. gentle-ai-worker | |
| T3 | S1, S3, S4, S5 | Public UI: "Reservar" form with franja availability and nearby alternatives, `/reserva/<token>` view and cancel. gentle-ai-worker | |
| T4 | S9 | Notifications: push to staff with `reservations.manage` on a new reservation, diner push opt-in on the reservation page, day-of reminder. gentle-ai-worker | |
| T5 | S6, S10 | Table link and anfitrión: pick today's reservation when opening a table, `tableSessions.reservaId`, anfitrión benefit (R6) in the waiter's discounts. gentle-ai-worker. Risk: item 3 (changes shared mesas and descuentos code) | |
| T6 | S1-S11 | Docs close: feature spec to built behavior, modelo-datos, features README status and SVG after the owner test. gentle-ai-worker | |

## Log

- L1. User request (27/11/2026): "vamos con otro punto fuerte de la app, metemos la feat reservas"
- L2. Owner decisions (form, 27/11/2026): base "Mergealos primero (en orden) y arrancá desde main" (done: PRs #38, #35, #36, #37, #34 merged, main 01a3108); franjas "Franjas fijas por día de la semana (ej. 20:00, 21:30, 23:00), configurables"; cupo "Personas (ej. 40 por franja)"; confirmación "Siempre automática si hay cupo"; grupo grande 10 (not used: confirmation is always automatic); tolerancia 15; no-show "Sola (libera el cupo)"; cancelación "Puede cancelar con su enlace hasta la hora de la reserva"; ventana 30; identidad "No: nombre y teléfono, y gestiona con un enlace propio"; límite por teléfono 2; recordatorio "Push (avisos) si el cliente lo aceptó; sin push no hay recordatorio"; anfitrión "El anfitrión es quien reservó; el mozo confirma los presentes y marca sus ítems"; encargado carga reservas telefónicas: yes; push al encargado: yes; configuración "Pantalla mínima en el panel de Reservas"; notas: none.
- L3. Agent decisions (owner may correct):
  - Confirmation is always automatic: a booking with cupo is stored `confirmada`; without cupo nothing is stored and the error lists the nearest franjas with room (same day first, then the following days, up to 3). No flow creates `pendiente`/`rechazada` now, so the panel builds no confirm/reject buttons; the states stay in the validator as the spec defines them.
  - The staff push (S9) fires on every new reservation, since none is pendiente.
  - Each franja has its own cupo in people; a reservation occupies only its franja. Dates and hours use `configuracion.zonaHoraria`. With no franjas configured for a weekday, that day takes no reservations (default: none configured).
  - Config lives in `configuracion.reservas`: franjas per weekday (`dia` 0 = domingo, like `takeAway.horario`) as `{hora "HH:MM", cupo}`, `toleranciaMin` 15, `ventanaDias` 30, `limitePorTelefono` 2.
  - Active reservation for the phone limit = `confirmada` (or `pendiente`) whose franja has not started. Phones are normalized like take-away. Staff-created bookings skip the phone limit but never the cupo.
  - The link is `/reserva/<token>` with an unguessable random token; only the token reads or cancels the reservation. Cancel is allowed until the franja start.
  - Arrival: marking arrival in the panel, or linking the reservation to a table session (T5), moves it to `finalizada`. At franja start + tolerancia a scheduled function moves a still-`confirmada` reservation to `no_presentada`.
  - Reminder: 12:00 bar time on the reservation day, only when the diner accepted push; a booking made after 12:00 for the same day gets no reminder.
  - Panel counter for Reservas: today's `confirmada` reservations not yet arrived.
- L4. T1 done. Worker decisions beyond L3: cupo is held by `pendiente`, `confirmada` and `finalizada`; staff bookings validate like public ones (franja exists, not started, inside the window); "today" is the calendar date in bar time; manual no-show only once the franja started; public `crear` returns `{token}`; limits cupo ≤ 1000, tolerance 1–240, window 1–365, phone limit 1–20, observaciones ≤ 300. Audit actions `configuracion.reservas`, `reservations.create|arrive|cancel|noShow` with labels. RED not observed (tests written after the code); the independent verify compensated with a differential check: removing the cupo check, phone limit, normalization, cancel-before-start, window or start checks each fails tests. Verify: PASS for S1-S5, S7, S8; advisories: rotating phones evades S5 (product limit), concurrency tests cannot exercise real OCC (the index-range read makes OCC conflict). Checks: reservas tests 59/59, full suite 134 files / 2073 tests, tsc clean, eslint 0 errors.
