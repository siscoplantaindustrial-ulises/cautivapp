# usabilidad-personal

Make the staff screens faster and simpler for the bar workers: 14 findings of the staff usability review (pagos-mercadopago L32), chosen by the owner.
Branch `feature/usabilidad-personal`, stacked on `feature/pagos-mercadopago` (the pagos panel only exists there). Functions first; aesthetics later (L2).

## Specs
- S1 (motivo-anular): quick reasons for voiding an item or cancelling a table order: "Error al cargar", "El cliente cambió de idea", "Sin stock", "Otro"; only "Otro" asks for free text. The motivo stays mandatory on the server (R5). No screen voids items or cancels table orders yet (`orders.anularItem`/`orders.cancelar` have no UI; the mozo screen was not chosen), so the list is a shared constant and component ready for that screen.
- S2 (rechazo-motivo): rejecting a take-away order uses quick reasons: "Sin stock", "Cocina saturada", "Estamos por cerrar", "Otro"; only "Otro" asks for free text.
- S3 (pagos-buscar): refunds use quick reasons: "Plato frío o mal hecho", "Sin stock", "Cobro equivocado", "Pedido cancelado", "Otro"; only "Otro" asks for free text. The pagos list gets a search box (customer, amount) and a "Solo en revisión" filter.
- S4 (cocina-todo, L2 "Opcional: se puede tocar 'Listo' directo (recomendado)"): each kitchen order card has "Empezar todo" and "Todo listo"; an item can go straight to "Listo" without "Preparar".
- S5 (cocina-mesa): the kitchen card shows which table ("Mesa 4") or the take-away/vianda customer's name, large, when the data exists.
- S6 (sector-tabs): the kitchen sector selector is buttons "Todos" / "Cocina" / "Barra" instead of a dropdown, still remembered per device.
- S7 (permiso-takeaway, L2): a user who can see the take-away panel but cannot act sees "Solo lectura: pedíle permiso al dueño".
- S8 (cobrar-directo): "Entregar y cobrar" becomes two buttons on the card, "Cobrar efectivo" and "Cobrar transf.", with no intermediate step; an order paid online keeps a single "Entregar".
- S9 (takeaway-orden, L2 "Pestañas con contador: Listos, Recibidos, Aceptados, En preparación (recomendado)"): on the phone the take-away panel shows tabs with counts in that order; wide screens may keep the columns.
- S10 (feedback): staff actions on the take-away panel confirm with a short message (e.g. "Pedido aceptado").
- S11 (botones): one convention: the forward action is the primary button, "Volver" is secondary (fix the pagos refund form and every screen touched here).
- S12 (hoy-avisos): on "Hoy" the push notification setup shows only as a small banner while notifications are not active.
- S13 (mozo-listos): "/mozo" shows "Listos para entregar" first, for whoever can see it today on "Hoy".
- S14 (carta-buscar): the owner's product list has a search box by name.

## Tasks
- [x] T1 (S2, S7, S8, S9, S10, S11, S1 component) — shared quick-reason component + take-away panel. Route: worker. Commit: see "feat(take-away): quick reject reasons, direct cobro buttons and phone tabs".
- [x] T2 (S4, S5 partial, S6) — kitchen screen. Route: worker (run after T1) + parent test update. Commit: see "feat(cocina): whole-order actions, direct Listo, customer name and sector buttons".
- [ ] T3 (S3, S11) — pagos panel (after T1: uses its component). Route: worker. Commit: —
- [ ] T4 (S12, S13, S14) — Hoy, /mozo, carta search. Route: worker (parallel with T3). Commit: —

## Log
- L1 (user, pagos-mercadopago L32): "haceme acordar cuando terminemos con toda la integracion de los pagos que necesito hagas de cuenta como si fueras un trabajador de el bar, hay cosas que creo son toscas, poco intuitivas o relantizadoras en la app. revisemos eso antes de avanzar pq necesito que la app sea simple y facil de usar para ellos"
- L2 (user, review table + decisions form, 2026-11-20): selected motivo-anular, cocina-todo, cocina-mesa, permiso-takeaway, cobrar-directo, rechazo-motivo, takeaway-orden, pagos-buscar, hoy-avisos, mozo-listos, feedback, botones, carta-buscar, sector-tabs (not mozo-flujo, not aviso-nuevo). Form: motivos anular "Error al cargar / El cliente cambió de idea / Sin stock / Otro"; motivos rechazo "Sin stock / Cocina saturada / Estamos por cerrar / Otro"; motivos devolución "Plato frío o mal hecho / Sin stock / Cobro equivocado / Pedido cancelado / Otro"; cocina "Opcional: se puede tocar 'Listo' directo (recomendado)"; permiso "Mostrar 'Solo lectura: pedíle permiso al dueño' (recomendado)"; take-away móvil "Pestañas con contador: Listos, Recibidos, Aceptados, En preparación (recomendado)"; notas: "Es la estetica. pero luego lo vemos cuando terminemos lo que es funciones, por ahora es lo de menos la estetica"
- L3 (parent): `orders.anularItem` and `orders.cancelar` have no UI caller (grep of `components/` and `app/`), so S1 only ships the shared list/component.
- L4 (T1 worker): `lib/motivos/motivos.ts` (lists + `resolverMotivo`), `components/motivos/selector-motivo.tsx` (`SelectorMotivo`), take-away panel: S2 reject reasons, S7 note, S8 "Cobrar efectivo"/"Cobrar transf." (online-paid: "Entregar"), S9 tabs below `lg` (plus "Para revisar" when non-empty), S10 "Pedido aceptado"/"Pedido rechazado"/"Pedido entregado" for 5 s, S11. Deviation kept: "Confirmar rechazo" stays danger-styled (destructive confirm). Generic copy lives in `lib/`/`components/`, not `bars/`. Only pure logic tested (no component tests in the repo); not seen in a browser.
- L5 (T2 worker + parent): item `pendiente → listo` is valid (`transicionItemValida`); new `cocina:empezarTodo`/`cocina:todoListo` (one atomic write per order, `orders.prepare`, optional `sectorId`, sector-restricted members get FORBIDDEN outside their sectors); `cocina:cola` returns `cliente` (take-away/vianda name; no phone, no prices); sector buttons keep `CLAVE_SECTOR`. S5 deviation: orders have no table number in the data model, so mesa orders show only "Mesa" (needs the mozo/mesas feature). Two old tests asserted the old rule; parent rewrote them to keep an invalid-transition check (`pendiente → entregado`; `listo → en_preparacion`). vitest 1120/1120, tsc and eslint clean. New copy in `components/cocina/textos.ts`.
