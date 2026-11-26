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

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 | S2, S3, S4, S8 | Backend for people and assignment: session people, item assignment (waiter and diner access), and the bill grouped by person with subtotals. gentle-ai-worker. Risk: item 2 (diner token writes) | — |
| T2 | S5, S6, S7, S8, S9, S10 | Backend for paying by person or by items/fractions: quote, item reservations, all medios, saldo manda, mixing with partes/monto. Includes ADR-011. gentle-ai-worker. Risk: item 4 (concurrent reservations) | — |
| T3 | S2, S3, S4, S5, S9, S11 | Waiter UI: "a nombre de" chip that stays selected in the comanda form, Cuenta tab grouped by person, reassigning items, and charging by person or items. gentle-ai-worker | — |
| T4 | S3, S4, S5, S6, S11 | Diner UI: Mi mesa grouped by person, claim or share items, and pay by person or by items and fractions. gentle-ai-worker | — |
| T5 | S1-S11 | Docs close: feature spec §5/§14 updated to what was built, the cuenta-en-vivo note, and the features README status with its SVG. gentle-ai-worker | — |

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
