# mesas-y-sesiones

Tables, table sessions with a 6-digit code, and per-device diner access. Source spec: `docs/features/mesas-y-sesiones.md`, decision record `docs/decisiones/ADR-003-sesiones-mesa.md`. Branch `feature/mesas-y-sesiones` from main 8356006.
Orders, payments and waiter calls are out of scope (spec §3). Payments stay manual for now (L1).

## Specs

- S1. Alcance: "Alta de mesas en el panel (15 en La Cautiva), sector del salón opcional, hoja de QR para imprimir." Salon sectors are a list managed in the panel, and each table picks one optionally (L2). They are new and unrelated to the production sectors (`productionSectors`).
- S2. Alcance: "Abrir y cerrar mesa desde el celular del mozo, con cantidad de comensales y reserva asociada opcional." No `reservas` table exists yet, so the associated reservation waits for the reservas feature (L3).
- S3. Alcance: "Código de 6 dígitos por sesión, visible solo para el personal."
- S4. Alcance: "Pantalla del comensal para ingresar el código; acceso propio por dispositivo."
- S5. Alcance: "Regenerar código; revocar accesos."
- S6. RF1: "Escanear QR sin sesión abierta lleva a la carta." RF2: "Con sesión abierta, pide el código y une el dispositivo." RF3: "El mozo ve dispositivos unidos y puede revocarlos."
- S7. R1: "El QR lleva un identificador aleatorio, nunca el número de mesa."
- S8. R2: "Abrir una mesa crea una sesión con un código aleatorio de 6 dígitos, guardado hasheado." R9: "Una mesa no puede tener dos sesiones abiertas."
- S9. R3: "Unirse exige el identificador de la mesa y el código vigente de su sesión abierta."
- S10. R4: "Cinco códigos incorrectos en una sesión bloquean el ingreso 10 minutos y avisan al mozo." The notice goes to the waiter who opened the table (L2).
- S11. R5: "El acceso es un token aleatorio por dispositivo, guardado hasheado, que solo sirve para esa sesión."
- S12. R6: "Regenerar el código invalida el anterior; los accesos ya emitidos siguen salvo que se revoquen." R7: "Cerrar la mesa revoca todos los accesos."
- S13. R8: "Ninguna consulta devuelve datos de una sesión sin un acceso válido de esa sesión o permiso de personal."
- S14. R10: "Una mesa con saldo pendiente no se cierra sin registrar el motivo."
- S15. Validaciones: "Código numérico de 6 dígitos; rate limiting por dispositivo e IP en el ingreso." Today: limits per session (R4) and per device. The per-IP limit is pending (L2).
- S16. Permisos: "`tables.open`, `tables.close`; comensal con acceso válido."
- S17. Estados: "Mesa: `libre` → `ocupada` → `libre`. Sesión: `abierta` → `cerrada`. Acceso: `activo` → `revocado` o `vencido`."
- S18. Errores: "Código incorrecto: "Código incorrecto, te quedan N intentos". Bloqueada: "Pedile el código al mozo"."
- S19. Escenarios: "Ingreso desde dos dispositivos a la misma mesa." / "QR de la mesa 3 con código de la mesa 5 → rechazado." / "Acceso de una sesión cerrada → rechazado." / "5 intentos fallidos → bloqueo y aviso." / "Regenerar código → el viejo falla." / "Acceso de la mesa 3 usado para leer la mesa 5 → no encontrado."
- S20. Aceptación: "Reglas con test; probado con dos celulares en dos mesas."

## Tasks

- T1 [S1 S7 S16 S17] Backend: salon sectors and tables (create, edit, deactivate, random `qrId`), staff queries, audit, tests. Route: inline. Risk: none. Done, commit 3304ff1 (suite 1197/1197, tsc and eslint clean; RED observed: the functions did not exist). That commit is a slice boundary (444 lines).
- T2 [S2-S6 S8-S19] Backend: sessions (open with diner count, hashed code, regenerate, close with R10 motivo), public join by `qrId` + code + device, lock + notice, hashed per-device access tokens, revoke, diner session query by token, tests for each rule and S19. Route: inline, then gentle-ai-worker for the module (context backstop). Risk: item 2 (diner access). Done, commit 86a4473 (RED 23/23 observed; suite 1226/1226, tsc and eslint clean).
- T3 [S1] Panel `/panel/salon`: tables and sectors admin plus a printable QR sheet. Route: gentle-ai-worker after T2, in parallel with T4 and T5. Done, commit b570791.
- T4 [S2 S3 S5 S6 S10 S14] Waiter `/mozo`: tables by sector, open/close, show and regenerate the code, joined devices and revoke, lock warning. Route: gentle-ai-worker after T2. Done, commit cca1aac.
- T5 [S4 S6 S9 S18] Diner QR landing: without a session → carta; with one → code entry and join; `/mesa` with the access. Route: gentle-ai-worker after T2. Done, commit d67c103 (final checks: suite 1264/1264, tsc, eslint, build ok).
- T6 [S8-S13 S15 S19] Independent verify of T2. Route: gentle-ai-verify. Done: PASS, no blockers (L8).
- T7 [S1-S20] Docs (`docs/modelo-datos.md`, `docs/arquitectura.md`, spec §14) and the owner's test with two phones. Route: inline. Docs done in c757316. Pending: the owner's test with two phones (S20). Slice boundaries: T2 86a4473 stands alone (Risk item 2); the UI is in b570791, cca1aac and d67c103.

## Log

- L1 (24/11/2026, user): "todo lo que es pedidos y llevar la cuenta en la app, los cobros se van a estar haciendo manualmente por ahora, asique seguimos con la feat mesas-y-sesiones" (caja-diaria paused just before).
- L2 (24/11/2026, user decisions): Sectores: "Lista administrable en el panel (recomendado)". Rate limit IP: "Por sesión y dispositivo; IP después (rec.)". Aviso bloqueo: "Al mozo que abrió la mesa (recomendado)".
- L3 (exploration): there are no tables, sessions or accesses in the schema. `orders.canal` already has "mesa", and `docs/modelo-datos.md` plans `orders.sessionId → tableSessions`. `/mesa`, `/mozo` and `/panel/salon` (nav `disponible:false`) are stubs. `tables.open` and `tables.close` exist (mozo, encargado, dueno). Take-away tokens are stored plain, and convex has no hashing helper (use `crypto.subtle.digest`). No rate limiting exists. Convex cannot see the client IP. There is no `reservas` table, so the S2 reservation is deferred. The old branch `feature/mesas-y-sesiones` (already in main) was fast-forwarded to main. A CRLF-only diff of `convex/_generated/api.d.ts` was stashed (`stash@{0}`).
- L4 (agent technical decisions): configuring sectors and tables needs `settings.manage`, and listing them needs `tables.open`. The audit has two actions, `salonSectors.configure` and `tables.configure`, one row per table. Because R2 stores the code hashed, the waiter sees it only on open or regenerate. If they forget it they regenerate it, and R6 keeps the devices already joined. Join attempts must not throw (a throw would roll back the failed-attempt counter), so `unirse` returns a result. Closing a session marks its accesses `vencido`, and revoking marks them `revocado`.
- L5 (24/11/2026, user): "del resto de feats que quedan a que le damos prioridad si la idea es dejar si o si funcionando la parte cliente/mozo/cocina? lo que es cobros y manejo del local puede quedar fuera por el momento".
- L6 (24/11/2026, user, after the proposed order): "entonces hacemos todo menos stock, caja-diaria, puntos y reportes. el resto se hace TODO". Roadmap after this feature: comandas-mozo → cuenta-en-vivo (with a simple manual mesa payment) → llamar-mozo → descuentos-puntuales → pago-en-mesa → pago-por-items → reservas → promos. pago-en-mesa lists caja-diaria as a dependency, so its caja part is out while caja-diaria is paused.
- L8: T6 verify PASS (S8-S13, S15, S19; 69/69, tsc clean), no blockers. Non-blocking notes: (1) random device ids dodge the per-device window, while the session lock still holds; (2) about 720 guesses per session per day out of 1e6 codes; (3) a correct code does not reset `fallidos`; (4) `regenerarCodigo` and `revocar` take ids with no table scoping, which is fine for staff. T3, T4 and T5 were done by three workers. T5 was first rejected by a false surface overlap (`(comensal)` read as a glob) and relaunched after T3 and T4. Copy lives in `bars/la-cautiva/textos-salon.ts`, `textos-mozo-mesas.ts` and `textos-mesa.ts`. The waiter's code is kept in localStorage per session and cleared on close. `/mozo` keeps the existing "listos para entregar" block. No component render tests; the pure logic is tested in `lib/salon-panel` (17), `lib/mozo-mesas` (7) and `lib/mesa-comensal` (14).
- L9 (24/11/2026, user, testing S20): "no puedo hacer el paso 3 pq el qr lleva a localhost, y desde un celu no puedo acceder, como hacemos esa parte? podes abrirme un puerto en la red para que pueda acceder?" Findings: `next dev` already listens on 0.0.0.0:3000, and the firewall allows node.exe on the Public profile, which is the active one. Fixes: `allowedDevOrigins` for 192.168.*.* and 10.*.*.* (dev only). The diner device id switched from `crypto.randomUUID` (secure contexts only, so it would fail on http over the LAN) to `getRandomValues` (`nuevoDispositivo`, RED observed, suite 1265/1265). The QR uses the panel's origin, so the QR sheet must be opened via http://192.168.0.61:3000.
- L7 (T2): the worker fixed 3 genuine test bugs, without weakening any assertion. First, convex-test stamps each transaction at max(clock, last commit + 1 ms), so the times are compared with `closeTo` and the lock boundaries use the stored `bloqueadaHasta`. Second, the countdown expected the plural form for 1 attempt left. Third, a user with no membership gets NOT_FOUND, not FORBIDDEN, so the test uses `cocina`. Known limit: a public caller can dodge the per-device window by sending random device ids. The per-session lock still holds, and the per-IP limit is pending (L2). UI contract for T3-T5: the QR encodes `<origin>/m/<qrId>`. The diner page keeps a random `dispositivo` id and the access token in localStorage. UI copy goes in new files `bars/la-cautiva/textos-<area>.ts` (one per worker, no shared file), wired into `BarCopy` later if needed. The nav item "Salón" was enabled by the parent.
