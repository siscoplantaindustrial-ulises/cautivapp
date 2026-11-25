# llamar-mozo

The diner calls the waiter with a reason from Mi mesa, and staff see the call, answer "Voy" and mark it "Atendido". The on-screen button is temporary: the owner is building a physical device that will replace it later.
Branch `feature/llamar-mozo`, stacked on `feature/cuenta-en-vivo` (3e57c15). Product spec: `docs/features/llamar-mozo.md`.

## Specs

- S1. Motivos: "pedir la cuenta, quiero pedir, necesito algo, otro (con texto corto)". Texto de "otro" hasta 80 caracteres. The physical device will have "Varios botones con motivo" (L2), so the device reasons are the same set (without free text).
- S2. RF1 "Crear y cancelar llamados desde Mi mesa." RF2 "El comensal ve el estado del llamado."
- S3. Estados: "`activo` → `en_camino` → `atendido`; `activo` → `cancelado`."
- S4. R1 "Un solo llamado activo por mesa y motivo." Error handling: "Llamado duplicado: se muestra el existente." Test scenario: "Dos llamados "pedir la cuenta" seguidos → uno."
- S5. R2 "Solo con acceso válido de la sesión, o desde un llamador físico registrado." For now only the session access exists; the device path is deferred (S9). Rate limit: "1 llamado cada 30 segundos por acceso".
- S6. R3 "Cerrar la mesa cancela sus llamados activos."
- S7. R4 "Se guarda el tiempo hasta "Voy" y hasta "Atendido" para reportes."
- S8. Staff: "Pantalla Llamados del mozo con aviso y sonido; respuesta "Voy" y "Atendido"." Permission `calls.attend`. Aviso (push and sound) goes "A todos los que atienden llamados" (L2): every member with `calls.attend`; the first one to tap "Voy" takes it. Where: "Pestaña Llamados + marca en Mis mesas" (L2): enable `/mozo/llamados` and show a call mark on each Mis mesas table card. Acceptance: "llamado visible en el celular del mozo en menos de 2 segundos."
- S9. Device-ready model, device entry later: "Más adelante, con el aparato armado" (L2). Each call stores its `origen` (`pantalla` now; `dispositivo` reserved), so the device can later create calls without changing the staff side. No HTTP endpoint and no device registry in this feature.

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 | S1, S3-S7, S9 + S8 backend (queries, Voy/Atendido, push to calls.attend) | gentle-ai-worker; Risk: item 2 (diner access guard) → independent verify | fc14c4b |
| T2 | S2 diner UI in Mi mesa (motivos, estado, cancelar) | gentle-ai-worker | d0846d3 |
| T3 | S8 staff UI (/mozo/llamados with sound, Voy/Atendido, mark on Mis mesas) | gentle-ai-worker | 395a276 |
| T4 | Docs: docs/features/llamar-mozo.md §14-15, docs/modelo-datos.md waiterCalls | gentle-ai-worker (with T3) | 395a276 |

## Log

- L1 (25/11/2026, owner, verbatim): "seguimos con la feat llamar-mozo, estoy trabajando en un aparato fisico para hacer esto asique es temporal, una vez lo tenga armado lo conectamos a esta app y en lugar de usar un boton en la pantalla usan este aparato"
- L2 (25/11/2026, owner answers): device sends "Varios botones con motivo"; device entry "Más adelante, con el aparato armado"; aviso "A todos los que atienden llamados"; staff view "Pestaña Llamados + marca en Mis mesas".
- L3 (agent): one `waiterCalls` entity with `origen` so the screen button and the future device are two inputs into the same flow.
- L4 (T1 worker, fc14c4b): API `llamados:crear|cancelar|propios` (diner, `{qrId, token}`, same guard as `mesas:cuenta`), `llamados:activos|voy|atendido` (calls.attend), `salon:mesas` sesion.llamados / llamadosSinVoy. Rate-limited create returns `{ok:false, motivo:"muy_seguido", mensaje, esperarMs}`; a duplicate returns the existing call `{ok:true, existente:true}` and doesn't count. Second Voy → INVALID_TRANSITION (first wins). Atendido only from en_camino. Push "Llamado de mesa" / "Mesa N · <Motivo>" to /mozo/llamados. Suite 1458/1458. Slice boundary: the branch is stacked on unpublished cuenta-en-vivo, so the stack is past 400 lines; choose the PR shape when publishing.
- L5 (agent, 25/11/2026): independent verify of T1 (item 2) PASS for every S#, no blockers. T2 d0846d3 and T3+T4 395a276 by gentle-ai-worker. Suite 108 files / 1483 tests, tsc clean, next build OK. Pending: the owner's phone check (diner call → waiter screen in < 2 s, two waiters on Voy, Mis mesas mark). The device entry (S9) waits for the device. Deferred: a Llamados counter in the mozo nav (ContadoresDelPanel is panel-only).
