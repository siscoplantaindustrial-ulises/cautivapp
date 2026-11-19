# Feature: viandas
Source spec: `docs/features/viandas.md` (Etapa 2 · Riesgo: medio). Depends on pedidos-core, roles-y-acceso, avisos.
Branch: `feature/viandas`, from `main` at b420019 (take-away merged).
Read everything until `## Log` before working.

## Specs
- S1 (§1): "Publicar el menú de viandas, tomar pedidos con guarnición y que la cocina sepa qué preparar."
- S2 (§2, RF1): "Panel: menú por día o semana con plato, guarniciones permitidas, precio, cupo y hora de cierre." / "Cargar, copiar y editar menús por día." — per L2/L3: platos and guarniciones come from viandas' own catalog, not the carta; the cupo is per plato of the day; the hora de cierre defaults to 11:00 and is editable per day; pickup franjas are fixed franjas entered by hand per day.
- S3 (§2, R1, §7): "Cliente con cuenta: ve los menús cargados, elige plato, guarnición, cantidad y franja de retiro." / "Pedir una vianda requiere cuenta." / "Cliente para pedir".
- S4 (§2): "Pago al retirar en esta etapa; online con pagos-mercadopago." — online payment is out of scope until pagos-mercadopago.
- S5 (§2, RF3, R6, §7): "Panel: lista del día con cliente, teléfono, plato, guarnición, forma de pago y estado; totales por plato y guarnición." / "Lista y totales del día para cocina." / "Los totales por guarnición coinciden con la suma de pedidos no cancelados." / "`orders.read` para la lista; `products.write` para cargar menús."
- S6 (§2): "Reservar con días de anticipación si la semana está cargada." — per L2: only today and tomorrow (bar's calendar) can be ordered.
- S7 (RF2, R2, R5): "Pedir y cancelar antes del cierre." / "Pasado el cierre de un día no se aceptan ni cancelan pedidos para ese día." / "Cancelar antes del cierre libera el cupo."
- S8 (R3): "El cupo se descuenta en la misma transacción que crea el pedido: dos pedidos simultáneos nunca lo superan."
- S9 (R4): "La guarnición debe estar entre las permitidas del plato de ese día."
- S10 (R7): "Editar el precio de un menú con pedidos no cambia esos pedidos."
- S11 (§6): "Cupo entero ≥ 1; cierre anterior a la primera franja de retiro; cantidad 1–10."
- S12 (§8): "`aceptado` → `listo` → `entregado`; `aceptado` → `cancelado` antes del cierre."
- S13 (§9): "Cupo agotado o cierre pasado: mensaje claro con el próximo día disponible."
- S14 (§10, §11): "Reglas con test; un día completo probado: carga, pedidos, lista, retiro." / "10 pedidos simultáneos con cupo 8 → 8 aceptados." / "Pedido a las 11:01 con cierre 11:00 → rechazado." / "Guarnición de otro día → rechazada."
- Out of scope (§3): "Envío a domicilio (el modelo no debe impedirlo)."

## Tasks
- [ ] T1 — S2, S10, S11: schema (`viandaMenus`, `viandaPlatos`), pure rules in `convex/_lib/viandas.ts` (menu/franja/cierre/cupo validation, bar date, ordering window today+tomorrow), panel menu mutations and queries (`products.write` to write, `products.read` to read): create/edit day, add/edit/remove plato, copy a day. Route: inline. Commit: —
- [ ] T2 — S3, S4, S6, S7, S8, S9, S11, S12, S13, S14: customer backend: optional `orders.vianda` snapshot, public menus query (today and tomorrow), `customerQuery` wrapper (+ coverage), `viandas:pedir` (customerMutation; R1–R4, cupo in the same transaction, order created `aceptado`), customer cancel before cierre (frees cupo), my orders. Risk: item 2 (new customer-level wrapper and customer mutations), item 4 (cupo under concurrent orders, R3). Route: inline + gentle-ai-verify; own commit. Commit: —
- [ ] T3 — S5, S12, S14: panel daily list backend: list by day (`orders.read`) with customer, phone, plato, guarnición, payment, state; totals per plato and guarnición over non-cancelled orders (R6); mark listo, delivered and charged; staff cancel before cierre. Route: inline. Commit: —
- [ ] T4 — S2, S5, S11, S12: panel UI `/panel/viandas`: menu editor per day (cierre, franjas, platos, guarniciones, precio, cupo, copy a day) and the daily list with totals and actions; enable the nav entry. Route: gentle-ai-worker (parallel with T5). Commit: —
- [ ] T5 — S3, S6, S7, S13: customer UI: vianda del día on Hoy, `/viandas` with today and tomorrow, order form (plato, guarnición, cantidad, franja), my viandas with cancel, clear errors with the next available day. Route: gentle-ai-worker (parallel with T4). Commit: —
- [ ] T6 — S14: docs (`docs/features/viandas.md` decisions), full-day manual check (load, orders, list, pickup), close log. Route: inline. Commit: —

## Log
- L1 (user): "vamos a trabajar en la feat viandas"
- L2 (user decisions): cierre "11:00 por defecto, editable por día (Recomendado)"; cupo "Por plato del día (Recomendado)"; franjas "Franjas fijas cargadas a mano"; anticipación "Solo hoy y mañana".
- L3 (user decision): platos y guarniciones "Catálogo propio de viandas (Recomendado)" — loaded in /panel/viandas, not from the carta; the order keeps its own snapshot of plato, guarnición and price, so `orderItems` and the table kitchen queue are untouched.
- L4 (evidence, exploration): `orderItems.productId`, `variantes[].grupoId/opcionId` are required ids into the carta, so vianda orders keep their line in `orders.vianda` (snapshot) instead of `orderItems`. `_lib/pedidos.ts` already allows vianda `aceptado` → `listo`. `customerMutation` exists (`convex/_lib/wrappers.ts:257`), there is no `customerQuery`; `wrapper-coverage.test.ts` forbids id args on customer-level functions, so customer cancel takes a non-id key. Nav entry `/panel/viandas` exists with `disponible: false` (`bars/la-cautiva/copy.ts:134`); Hoy renders `hoy.vianda.vacio` (`app/(comensal)/page.tsx:49`).
