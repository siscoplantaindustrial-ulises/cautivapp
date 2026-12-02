# panel-contadores

The panel drops "Hoy", renames "Pedidos" to "Take away", and shows a live counter next to each tab that has something to review, so the owner notices without opening the tab or hearing a push. Branch `feature/panel-contadores`, stacked on `feature/comandas-mozo` (a8191fd).
Source: the owner's request after the comandas-mozo phone test (L1). Out of scope: Salón has no counter (L2). Reservas is not built yet (`disponible:false`), so its counter waits for that feature.

## Specs

- S1. "vamos a quitar la seccion "hoy" pq no muestra informacion importante". The Hoy tab and its page go away. `/panel` takes the user to their first visible tab, and the push preferences that lived on Hoy move to the account menu (L3).
- S2. "la seccion pedidos la vamos a renombrar a take away". Only the label changes: the tab already shows take-away orders only.
- S3. "si hay un pedido de take away, pagos para revisar, reservas, vianda reservada, etc. salga un circulito al lado del nombre de la pestaña con el numero de cosas a revisar ahi". The counter is what still needs an action ("Lo pendiente de acción (Recomendado)"): it drops only when the thing is resolved, whether or not the user opened the tab. A counter of 0 shows nothing.
  - Take away: "Por aceptar y en revisión (Recomendado)". That is pending orders plus orders under review (left open from a previous bar day).
  - Viandas: "Las de hoy sin entregar (Recomendado)". That is today's vianda orders that are neither delivered nor cancelled.
  - Pagos: payments flagged for review.
  - Salón: "Sin contador".
  - Each counter shows only to members with that tab's permission.
- S4. "tene en cuenta que las notificaciones quizas no se escuchan por la musica, puede pasar por alto". The counters update live, with no reload, and are visible in the desktop sidebar and in the mobile tab row.

## Tasks

- T1 [S3 S4] Backend: one live query with the counter of each tab the member may see (take away, viandas, pagos). Tests for each count, its boundaries (resolved items drop), and permissions. Route: gentle-ai-worker (context backstop), together with T2.
- T2 [S1-S4] Nav and panel:
  - Remove Hoy and its page; `/panel` redirects to the first visible tab.
  - Move the push preferences to the account menu.
  - Rename Pedidos to Take away.
  - Show the counter badge on the tabs.
  - Update `lib/acceso/nav.test.ts` and the e2e `/panel` expectations.
  Route: gentle-ai-worker, after T1 in the same run.
  Done for T1 and T2 by gentle-ai-worker:
  - RED: the `panel` module was missing. The suite is now 1338/1338, tsc and eslint are clean, and `next build` is OK.
  - `panel:contadores` uses the `member` level and filters each counter by its tab's permission. The parent added it to `MEMBER_LEVEL` in `convex/_test/coverage.helper.ts`, so Pagos is not hidden from a member with `payments.refund` and no `orders.read`.
  - The push preferences sit in the panel sidebar foot on desktop and above the content on mobile.
  - The e2e test was edited but not run.
- T3 Docs and the owner's check on the panel. Route: inline. Docs done: `docs/features/cocina-y-barra.md` no longer lists Hoy. The `reportes.md` "Pantalla Hoy" is a future spec, so it stays. The branch was rebased onto comandas-mozo 8c1fe80. Owner check passed (see odd/tasks/panel-mobile-y-pagos.md L6).

## Log

- L1 (25/11/2026, user): "anda todo perfecto. algo q note igual es que por mas q marque como entregado, en http://192.168.0.61:3000/panel en la pestaña "hoy" aun figuraban los pedidos y podia volver a marcar entregados, cosa que no deberia ser asi. otra cosa, vamos a quitar la seccion "hoy" pq no muestra informacion importante, y la seccion pedidos la vamos a renombrar a take away. ademas quisiera que si hay un pedido de take away, pagos para revisar, reservas, vianda reservada, etc. salga un circulito al lado del nombre de la pestaña con el numero de cosas a revisar ahi, pq sino hasta que yo no entre a la pestaña no me entero de nada, tene en cuenta que las notificaciones quizas no se escuchan por la musica, puede pasar por alto". The delivered bug was fixed in comandas-mozo T7 (a8191fd).
- L2 (25/11/2026, user decisions):
  - Qué cuenta: "Lo pendiente de acción (Recomendado)".
  - Take away: "Por aceptar y en revisión (Recomendado)".
  - Viandas: "Las de hoy sin entregar (Recomendado)".
  - Salón: "Sin contador".
- L3 (exploration and agent decisions):
  - Tabs live in `bars/la-cautiva/copy.ts:132-151` (`panel.nav`) and render in `components/nav/navegacion.tsx:44-84`, which is shared by panel (lateral) and mozo (pestanas).
  - `/panel` is Hoy (`app/panel/page.tsx`: ListosParaEntregar, PreferenciasAvisos, Vacio). `lib/acceso/aterrizaje.ts:25` lands owners on `/panel`. `e2e/entradas.spec.ts:65-80` expects `copy.panel.vacio` on `/panel`, and `lib/acceso/nav.test.ts:60` lists the visible labels.
  - Sources: `takeawayPanel.cola` (`convex/takeawayPanel.ts:91`, heavy), `viandasPanel.lista` (`:30`, index `by_vianda_fecha`), and `devoluciones.lista` (`convex/devoluciones.ts:36`, payments with `revision`). A light count query is new.
  - Agent decisions: `/panel` redirects to the first visible tab, and the push preferences move to the account menu.
- L4 (25/11/2026, user): "listo todo, funciona de 10, commit push y merge, los pr por separados para mejor lectura".
