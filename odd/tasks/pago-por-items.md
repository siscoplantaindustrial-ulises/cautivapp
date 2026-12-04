# pago-por-items

The table bill is split by person: the waiter, and also the diners, put names on items. A diner who leaves early pays only their own part, by name or by picking items and fractions, and the table stays open for everyone else. It builds on the session-level payments and balance holds from pago-en-mesa (ADR-010).
Branch `feature/pago-por-items` from main a557dab. Product spec: `docs/features/pago-por-items.md`. Code map: L3. Owner decisions: L2. Agent decisions: L4.

## Specs

- S1. Goal (§1): "Que quien se va antes pague solo lo suyo y la mesa siga abierta para el resto." Scope (§2): "Elegir ítems propios de la cuenta." "Dividir un ítem compartido entre N participantes." "Marcar lo pagado para que nadie lo pague de nuevo."
- S2. Names on items. L8 (cuenta-en-vivo): "cuando el mozo va a cargar la comanda pueda ponerle un nombre al item, por ejemplo, voy a atender la mesa 3, donde hay 3 personas, pepito pidio coca cola y arroz, se carga la comanda a nombre de pepito mesa 3, desps maria en la misma mesa me encarga una pizza y una cerveza, se carga la comanda a nombre de maria en mesa 3." Owner proposal: "El mozo puede cargar una comanda a nombre de una persona, aunque la mesa use un solo dispositivo." "Las personas son etiquetas dentro de la sesión, no cuentas de usuario." "El nombre elegido queda seleccionado mientras el mozo carga los ítems siguientes." Owner decision (L2, who assigns): "El mozo, al cargar la comanda. Los comensales también pueden reclamar o compartir ítems desde el teléfono".
- S3. Shared and unassigned items. L8: "lautaro comparte pizza con maria, por lo que no tiene nada cargado a su nombre pero la pizza tiene que dividirla con maria". Owner proposal: "Un ítem se asigna entero a una persona, se reparte en partes iguales entre varias con `allocate` (los centavos suman exacto) o queda "de la mesa" y se divide entre todos." "Asignar es opcional: lo no asignado se muestra como "sin asignar"." Owner decision (L2, unassigned items): "Se reparten en partes iguales entre todos los nombres de la mesa y se suman al subtotal de cada uno". The assignment of an item that is reserved or paid cannot change (agent decision L4, from the proposal's recommendation: "bloquearla, para que no cambie el monto de nadie a mitad de un pago").
- S4. Bill grouped by person, no payer. L8: "en la cuenta en vivo los items se ven por separado por persona, y subtotal, para saber cuanto tiene que pagar cada uno." Owner decision (L2, what other diners see): "Ítems agrupados por nombre con subtotal, y cada ítem marcado pagado o pendiente como hoy. No se muestra quién pagó, así se respeta R3 de cuenta-en-vivo". cuenta-en-vivo R3: "No muestra quién pagó cada parte, solo qué está pagado". RF2: "Ver qué ítems ya están pagados o en proceso."
- S5. Paying a part. Owner decision (L2, how a diner pays): "Las dos cosas", meaning both options offered: "Elige un nombre ("Pago lo de María") y paga su subtotal. Lo compartido ya viene dividido según la asignación" and "Marca ítems sueltos y fracciones ("1/2 pizza, 1 cerveza") sin usar nombres". RF1: "Seleccionar ítems y fracciones, ver el monto y pagar." R1: "La suma de fracciones asignadas de un ítem nunca supera la cantidad original." R2: "El importe de una fracción se calcula con `allocate`, incluido el descuento proporcional del ítem." Validations (§6): "Fracciones de 1/2 a 1/10; al menos un ítem." Scenario: "Pizza de $9.000 dividida en 4 → 2.250 cada uno; con descuento de 15 %, reparto exacto."
- S6. Reservation and concurrency. R3: "Un ítem o fracción en un pago en curso queda reservado y no puede elegirse en otro pago." States (§8): "Fracción: `disponible` → `reservada` → `pagada`, o `reservada` → `disponible` si el pago falla." Errors (§9): "Ítem tomado por otro mientras elegía: se avisa y se quita de la selección." Scenario: "Dos personas eligen el mismo ítem a la vez → uno lo obtiene."
- S7. Mixing with the other forms. Owner decision (L2): "Se pueden mezclar y el último paga lo que quede ("el saldo manda")". R4: "El saldo manda: si antes hubo pagos por monto, el último paga el saldo restante, no la suma de sus ítems." Owner proposal: "La mesa siempre puede volver a "dividir todo en partes iguales entre N"." Scenario: "Pago por monto y luego por ítems → el último paga el saldo." Acceptance (§10): "Reglas con test; la igualdad de `docs/testing.md` se cumple en todos los escenarios." pago-en-mesa R9 still holds: "La suma de pagos aprobados nunca supera el total exigible."
- S8. R5: "Ítems bonificados al anfitrión no se pueden elegir." Any item whose net amount is 0 counts as bonificado (agent decision L4).
- S9. Payment methods and tip. A payment by person or by items uses the same methods and tip as pago-en-mesa (agent decision L4): the diner picks Mercado Pago, Efectivo or Tarjeta, Efectivo or Tarjeta become a request the waiter confirms with "Cobrado", the waiter can register a manual payment, and the tip "va aparte: no reduce saldo ni suma puntos".
- S10. Receipt. Owner decision (L2): "Todavía no: igual que en pago-en-mesa, se deja para más adelante". R6 ("Cada pago parcial tiene su recibo con solo lo que cubrió.") is deferred.
- S11. Big tables and phones. L8: "el problema viene en una mesa de cumpleaños por ejemplo, con 10 personas, multiples pedidos, ahi esta el lio real para organizar todo." Risk (§13): "Complejidad de interfaz: probar con usuarios mayores en el piloto." pago-en-mesa L12: "en telefono los botones se ven apretados." Assigning, grouping and paying must be easy to use for a 10-person table on a phone.
- S12. Limit by comensales (L12): "arme una mesa con 2 comensales, quise probar y poner dividir entre 10, y me dejo hacerlo. eso no deberia pasar, no podemos dividir por un numero mayor a la cantidad de comensales que hay en una mesa!"
  - Owner decisions (L12):
    - Equal parts allow at most "Los comensales de la mesa" ("Con 2 comensales, solo se puede dividir en 2. Con 1, no aparece la opción de dividir.").
    - If more people arrive, "El mozo puede cambiarla" ("Con la mesa abierta, el mozo ajusta la cantidad de comensales y el límite de partes se actualiza. No se puede bajar por debajo de partes ya fijadas.").
    - Names: "Sí, no más nombres que comensales" ("si llega alguien, el mozo sube la cantidad de comensales").
  - The count is `tableSessions.comensales`.
  - The limit applies to the diner's `dividir` and the waiter's `dividirMesa`, and to creating people, including names created through `enviar`.
  - Lowering comensales below the fixed parts or below the existing names is rejected.

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 | S2, S3, S4, S8 | Backend for people and assignment: session people, item assignment (waiter and diner access), and the bill grouped by person with subtotals. gentle-ai-worker. Risk: item 2 (diner token writes) | 817ab5b (verified, L5) |
| T2 | S5, S6, S7, S8, S9, S10 | Backend for paying by person or by items/fractions: quote, item reservations, all medios, saldo manda, mixing with partes/monto. Includes ADR-011. gentle-ai-worker. Risk: item 4 (concurrent reservations) | 0b72c2e (verified, L6) |
| T3 | S2, S3, S4, S5, S9, S11 | Waiter UI: "a nombre de" chip that stays selected in the comanda form, Cuenta tab grouped by person, reassigning items, and charging by person or items. gentle-ai-worker | 88e4b8e (L7) |
| T4 | S3, S4, S5, S6, S11 | Diner UI: Mi mesa grouped by person, claim or share items, and pay by person or by items and fractions. gentle-ai-worker | cc3c527 (L8) |
| T6 | S12 | Limit equal parts and names to the table's comensales; the waiter can change comensales on an open table; the diner and waiter pickers cap at comensales. gentle-ai-worker. Risk: item 3 (changes the pago-en-mesa split validation) | da12501 (verified, L13) |
| T5 | S1-S11 | Docs close: feature spec §5/§14 updated to what was built, the cuenta-en-vivo note, and the features README status with its SVG. gentle-ai-worker | 05d6bcd (spec + cuenta-en-vivo note). README and SVG wait for the owner test and merge. |

## Log

- L1 (26/11/2026, user): "vamos con la feat pago-por-items"
- L2 (26/11/2026, owner form answers):
  - What the other diners see: "Ítems agrupados por nombre con subtotal, y cada ítem marcado pagado o pendiente como hoy. No se muestra quién pagó, así se respeta R3 de cuenta-en-vivo".
  - Who assigns: "El mozo, al cargar la comanda. Los comensales también pueden reclamar o compartir ítems desde el teléfono".
  - How a diner pays: "Las dos cosas".
  - Unassigned items: "Se reparten en partes iguales entre todos los nombres de la mesa y se suman al subtotal de cada uno".
  - Mixing: "Se pueden mezclar y el último paga lo que quede ("el saldo manda")".
  - Receipt: "Todavía no: igual que en pago-en-mesa, se deja para más adelante".
  - Notes: none.
- L3 (explore map, 26/11/2026):
  - Schema in `convex/schema.ts`:
    - `tableSessions` :166, with `division` :178
    - `tableAccesses` :191, no name field
    - `orders` :311
    - `orderItems` :395, with no person or paid field
    - `payments` :540, with `accesoId` :577
    - `balanceHolds` :611, amount-based and one per payment
  - Waiter comanda: `convex/comandas.ts:78` `enviar`.
  - Orders: `convex/orders.ts` `agregarItems` :59 and `anularItem` :225.
  - Bill: `convex/_lib/cuenta.ts:58` `cuentaDeSesion`. `ItemCuenta.pagado` is derived per order (oldest first, `convex/_lib/pagosSesion.ts:76` `cubrirEnOrden`).
  - `allocate` lives in `convex/_lib/allocate.ts:15`.
  - Equal split and holds: `convex/_lib/pagosMesa.ts` (`cotizarPago` :68, `dividirSesion` :123, `reservarPago` :143, `consumirReserva` :173, `liberarReserva` :188).
  - API: `convex/pagosMesa.ts` (`cotizar`, `estado`, `dividir`, `dividirMesa`, `pagar`, `cobrarManual`, `pedirPago`, `confirmarPedido`, `anular`).
  - Shared with take-away and viandas: `convex/_lib/pagosOrden.ts`, `cobros.ts` and `totales.ts`. Keep their behavior unchanged.
  - UI:
    - Diner: `components/mesa-comensal/mi-mesa.tsx`, `components/cuenta/ticket-cuenta.tsx`, `components/pago-mesa/pagar-mesa.tsx`.
    - Waiter: `components/comandas/pantalla-mesa.tsx`, `components/cuenta/cobrar-mesa.tsx` and the `*-mesa.tsx` payment components.
- L4 (agent decisions, 26/11/2026):
  - People:
    - People are per-session labels: a trimmed, non-empty name of at most 30 characters, unique per session ignoring case.
    - The waiter (with order permissions) and any diner with a valid access can create them.
    - Without people the bill looks exactly as today.
  - Assignment:
    - An item is assigned to zero or more people of its session.
    - Zero people means "sin asignar"/"de la mesa", split equally among all people of the session (S3).
    - The split uses `allocate` over the item's net amount in a stable person order, so the cents add up exactly.
    - Reassigning an item that is reserved or paid is rejected.
  - Bonificado: an item with net amount 0 is bonificado and cannot be chosen (S8).
  - Paying by person or by items is a new form on the existing session-level mesa payment (ADR-010).
    - Its amount is min(selection amount, saldo disponible), which is "saldo manda".
    - The covered items or fractions are recorded and reserved while the payment is in progress. They are released when it fails, is cancelled or expires, and become paid when it is approved.
    - Other forms (todo, partes, monto) keep covering what remains.
  - Payment methods, tip, one open payment per access, closing and the discount locks behave exactly as in pago-en-mesa.
  - No receipt for now (S10).
- L5 (T1 evidence, 26/11/2026):
  - Writer added the `sessionPersons` table and `orderItems.personaIds`.
  - New functions in `convex/personas.ts`:
    - `crear` and `asignar` for the waiter, needing `orders.create`. `asignar` replaces the item's whole list of people.
    - `crearComensal` and `asignarComensal` for diners, checked with `sesionDelAcceso`. `asignarComensal` adds or removes one person at a time and is idempotent.
  - At most 30 people per session.
  - `comandas:enviar` takes an optional `persona`, either an id or a name.
  - `cuentaDeSesion` returns `porPersona` only when the session has people.
  - The guard `itemAsignable` blocks reassignment while any payment is in process on the session. T2 must narrow it to item-level reservations.
  - Checks:
    - Independent verify passed S2, S3, S4 and S8, with no blockers.
    - Full suite: 123 files, 1867 tests. tsc clean.
    - Parent spot check: 55/55.
  - Commit slice: 951 lines, past the ~400-line guide. Choose the delivery shape (chained PRs) when publishing.
- L6 (T2 evidence, 26/11/2026):
  - Writer added the forms `persona` {personaId} and `items` {seleccion:[{itemId,numerador,denominador}]}. They work in `cotizar`, MP `pagar`, `pedirPago` and `cobrarManual`. `confirmarPedido` takes no form: it confirms what the request already reserved.
  - New table `itemCoverage`, one row per item and hold, with states `reservada` → `pagada` | `liberada`. Only the hold lifecycle and `anular` move it.
  - Fractions are exact integers: `UNIDAD` = lcm(1..30).
  - A second payment on a taken item gets CONFLICT with `itemIds`.
  - Saldo manda: when saldo disponible cuts a selection, only the lines that fit are covered. The rest of the money is an amount payment.
  - General payments cover what item-level payments did not, oldest first.
  - A late approval after release is an amount payment.
  - `itemAsignable` now blocks only covered items.
  - Bill fields:
    - Each item has `itemId`, `enProceso`, `falta` and `libre`, and `pagado` is item-level.
    - `porPersona` has `falta` per person and per item.
  - Accepted minors:
    - A discount on an item after it was paid by item can leave other items shown as paid with saldo 0. There is no overpay and the identity holds.
    - A remainder that can't be formed from 1/2..1/10 fractions is paid via todo, monto or persona.
  - Checks:
    - Independent verify passed S5-S10, with no blockers or majors.
    - The verifier's 4 probe scenarios were added as tests (58 in pagosMesaItems.test.ts).
    - Full suite: 124 files, 1926 tests. tsc clean.
  - Slice total: 2363 lines.
- L7 (T3 evidence, 26/11/2026):
  - New backend query `pagosMesa:cotizarMesa`: the waiter's quote, needing `payments.register`. It shares the helper `cotizarDeSesion` with `cotizar`, whose behavior is unchanged. Risk: item 3 (shared quote code), so an independent verify is pending.
  - Comanda form: "A nombre de" chips that stay selected (`components/comandas/a-nombre-de.tsx`).
  - Shared grouped view `components/cuenta/cuenta-por-persona.tsx`, with an `acciones` slot for T4.
  - Waiter `AsignarMesa`.
  - `CobrarMesa` gained the persona and items forms. It re-quotes before charging, and on CONFLICT it removes the taken items.
  - Checks:
    - Full suite: 126 files, 1957 tests. tsc clean. eslint shows 0 errors.
    - Parent spot check: 136/136.
  - No visual or phone check was done (nothing was rendered).
- L8 (T4 evidence, 26/11/2026):
  - Mi mesa shows the grouped ticket. The diner can add a name, pick "Soy …" (kept in localStorage per access and never sent as identity), use "Es mío", and open "¿De quién es?" to add or remove people with `asignarComensal`.
  - The pay flow adds "Lo de una persona" and "Ítems y fracciones", quoted with `cotizar` and shows a note when `recortado`. On CONFLICT it says "Alguien ya eligió o pagó: …" and drops those items.
  - Checks:
    - Full suite: 128 files, 1976 tests. tsc and eslint clean.
    - Parent spot check: 77/77.
  - Not rendered. A shared item repeats its claim controls in each sharer's group.
  - Slice total: 4571 lines in 4 commits.
- L9 (T3+T4 verification, 26/11/2026):
  - Independent verify (risk item 3, the `cotizar` refactor): no blockers or majors. S2, S3, S4, S5, S6 and S9 are met. S11 is met by code reading only.
  - The verifier reported 5 minors:
    - Accepted: the "en proceso" tag in the ticket without people.
    - Fixed:
      - The waiter's idempotency key is reset when taken items are dropped.
      - A selected item that became ineligible can be unticked again (waiter and diner).
      - A person who already paid in full is reset with a message, and a quote CONFLICT outside the selection now shows a quote failure instead of a stuck "Calculando…".
      - `personas:asignar` takes an optional `esperado` and answers CONFLICT when the item's list changed since the waiter started editing.
  - After the fixes, a parent full run gave 128 files, 1987 tests, tsc clean.
  - Pending: the owner's phone test with 2+ phones. Nothing was rendered.
- L10 (27/11/2026, user): "Del lado de cliente hay cambios de ui que quiero hacer, cambia lo de "Sin asignar / De la mesa" por algo mas corto pero claro, porque el texto al ser tan largo no entra ya que tiene el precio del plato al lado y eso queda feo". Fix f972311: the label is now "De la mesa" (shared by the diner and waiter grouped view), and names truncate while amounts never wrap. Focused tests 17/17, tsc and eslint clean. Not checked on a phone.
- L11 (27/11/2026, user): "listo todo probado y funcionando correctamente, podes commitear pushear y mergear". The owner phone test passed. README and dependencias.svg now mark pago-por-items as Hecho. Published as chained PRs.
- L12 (27/11/2026, user): "algo que se me ocurrio probar y vi que causo un error grave, arme una mesa con 2 comensales, quise probar y poner dividir entre 10, y me dejo hacerlo. eso no deberia pasar, no podemos dividir por un numero mayor a la cantidad de comensales que hay en una mesa!" Owner answers:
  - Max parts: "Los comensales de la mesa (recomendado)".
  - More people arrive: "El mozo puede cambiarla (recomendado)".
  - Names limited: "Sí, no más nombres que comensales (recomendado)".
  - Code: `dividirSesion` (convex/_lib/pagosMesa.ts:152) only checks PARTES_MIN 2 to PARTES_MAX 30, and `comensales` is set only at `mesas` open (convex/mesas.ts:39). Merge is on hold until T6 is done.
- L13 (T6 evidence, 27/11/2026):
  - The bug reproduced first.
  - `dividirSesion` now rejects when comensales < 2 or partes > comensales.
  - New `mesas:cambiarComensales`: needs `tables.open`, rejects going below the fixed parts or the names count, and is audited as `tables.open`.
  - The names cap is min(30, comensales).
  - The bill state exposes `comensales`.
  - Diner and waiter pickers cap at comensales. The waiter has a stepper in the open-table screen.
  - Checks:
    - Independent verify passed S12, with no blockers or majors.
    - Full suite: 130 files, 2008 tests. tsc and eslint clean.
    - Parent spot check: 133/133.
  - The first CI run of PR 2/5 (#35) failed on the unrelated e2e `conexion.spec.ts` offline banner. The other PRs carrying the same code passed, and the failed job was re-run.
- L14 (user, verbatim): "okei sigue sin convencerme, vamos a hacer una cosa. antes de la seccion La cuenta, vamos a hacer otra que diga pedidos, donde salga todo lo pedido y se pueda seleccionar quien pidio cada cosa, siendo posible marcar mas de un comensal para indicar que eso se divide entre esas personas puntuales, y tiene que estar el boton "de todos" que viene a reemplazar "de la mesa" siento que es mas intuitivo y facil de entender"
- L15 (decision, replaces the «Es mío | Es de la mesa» control of 4958c50): new diner section «Pedidos» before «La cuenta» lists every live item with one chip per name (multi-select) plus «De todos» (empty set); one tap = one `personas:asignarComensalConjunto` with the full new set and `esperado` (same access, guards and CONFLICT as the waiter `asignar`); paid, reserved or in-process items show read-only with the lock message. «La cuenta» no longer assigns. «De la mesa» is now «De todos» on the diner and waiter sides. `asignarComensal` stays as public API.
- L16 (user, verbatim): "hay algo que no captaste, esta todo bien, pero la seccion La cuenta, aunque este marcado "de todos" en algun producto, sigue saliendo una tarjeta que dice el nombre del comensal que lo pidio, entonces parece que hay 2 por pagar, si se selecciono "de todos" no deberia mostrarse lo otro. si queres poner la info de quien pidio cada cosa para saber esa info, ponelo arriba en pedidos, no armes tarjetas ni nada, deja como esta. dice "1 x gaseosa" agregale al lado un " · pidio (comensal)" y ya"
- L17 (decision, final): «La cuenta» lists a «De todos» item only in the «De todos» group and draws no card for a person with no own items (`vistaPorPersona`; their equal share stays in subtotal, falta and the payments, backend unchanged). «Pedidos» shows ` · pidió <name>` muted next to «1 × Gaseosa» from the new optional `orderItems.pedidoPor`, set once by `comandas:enviar` when the item is loaded «a nombre de» a person and never changed by reassigning; exposed as the name in `cuenta.items[].pedidoPor`; absent on older items → no label.
