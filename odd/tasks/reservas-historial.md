# reservas-historial

A monthly view of reservations in the panel: a calendar with the tables booked per day, the month totals, and CSV export, with every past month available. Today `/panel/reservas` only shows one day's agenda (`reservasPanel:agenda`, arg `fecha`).
Planned 11/12/2026 on branch `docs/planificacion-reservas-y-promos`. Implement on a feature branch from main. Related: `odd/tasks/reservas.md`, `docs/features/reservas.md`, ADR-012. Owner decisions: L2. Agent decisions: L3.

## Specs

- S1. Goal. User (L1): "me piden ver las mesas reservadas en el mes, un historial quizas podria servirnos".
- S2. View. Owner (L2): "Calendario del mes con mesas reservadas por día; tocás un día y ves la lista (recomendado)". Not chosen: "Lista del mes con filtros (fecha, estado)" and "Las dos: calendario + lista filtrable".
- S3. Month totals. Owner (L2): "Mesas reservadas", "Personas", "Llegaron", "No se presentaron", "Canceladas".
- S4. Export. Owner (L2): "Exportar el mes a CSV/Excel".
- S5. History range. Owner (L2): "Todo el historial". Not chosen: "Últimos 12 meses".
- S6. Out of scope: editing reservations from the month view (the day agenda keeps its actions), and reports beyond these totals (`reportes` stays paused).

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 | S2-S5 | Backend: a month query in `convex/reservasPanel.ts` (per-day tables and people, plus S3 totals) and the export data, behind the same permission as `reservasPanel:agenda`, using an index on `fecha` so any past month stays cheap (S5). Tests through the public queries, including month boundaries and each state. Surfaces: `convex/reservasPanel.ts`, `convex/_lib/reservas.ts`, `convex/schema.ts` (index only), their tests. gentle-ai-worker. Risk: item 2 if export exposes data beyond the agenda's permission | b353534 |
| T2 | S2-S5 | Panel UI in `/panel/reservas`: month calendar with tables per day, month navigation back without limit, tap a day to open its list (reuse the agenda), S3 totals, and an export button that downloads a CSV that Excel opens correctly. Surfaces: `components/reservas-panel/`, `app/panel/reservas/`, `bars/la-cautiva/copy.ts`, their tests. gentle-ai-worker. Risk: none | 6d049fe |
| T3 | S1-S6 | Docs: `docs/features/reservas.md` (month view and export), `docs/guia-de-uso.md`, features README status. gentle-ai-worker | this commit |

## Log

- L1. User request (11/12/2026), verbatim: "Tenemos varios cambios a implementar asiq necesito que bajemos todo a documentacion para hacerlo en varias sesiones. Primero que nada me piden ver las mesas reservadas en el mes, un historial quizas podria servirnos, luego tenemos un tema con las promos, lo que es por ejemplo "pizza libre" no podemos hacerla pq no esta la opcion, solo hemos puesto 2x1 y descuentos, falta la opcion esta de x comida libre, donde se marcan las comidas que entran dentro de esto y solo se cobra un monton fijo por este. ojo como lo implementamos te cuento por que: supongamos que hoy hay pizza libre como dije en el ejemplo, por lo que marcamos todas las pizzas como que entran en la promo, pero que pasa si alguien pide una pizza normal por fuera de esta promo, digamos solo quiere comer una pizza y ya, tiene que poder pagar el monto real de la pizza y no la promocion, porque el precio varia. otra cosa que me han comentado es que para ellos se ve poco intuitivo el tema del 2x1 [Image #1] en la imagen te muestro como lo ven ellos, yo entiendo que se trata de la promocion porque la programe yo xd asique lo tengo claro, pero hay que dejarlo explicito para los empleados del bar. organizamos todo y luego mando las tareas para arrancar a trabajar"
- L2. Owner decisions (gentle_ui form "Decisiones: historial de reservas, promo libre y 2x1 claro", 11/12/2026):
  - View: "Calendario del mes con mesas reservadas por día; tocás un día y ves la lista (recomendado)".
  - Totals: "Mesas reservadas", "Personas", "Llegaron", "No se presentaron", "Canceladas", "Exportar el mes a CSV/Excel".
  - Range: "Todo el historial".
  - Docs: "Rama nueva desde main solo para los docs y commit ahí".
- L3. Agent decisions, which the owner can override:
  - (a) Mapping to the `reservations.estado` values: "Mesas reservadas" and "Personas" sum reservations that held a place (`confirmada`, `finalizada`, `no_presentada`). "Llegaron" = `finalizada` (what `marcarLlegada` sets). "No se presentaron" = `no_presentada`. "Canceladas" = `cancelada`. `pendiente` and `rechazada` don't count. The worker confirms these states against the code before building.
  - (b) Tables per reservation use the stored `mesas`; reservations from before reservas T9 use ceil(personas / current `personasPorMesa`), like the rest of reservas.
  - (c) The month is the calendar month of `fecha` in the bar's time zone. The view opens on the current month and also navigates forward into the booking window.
  - (d) The CSV has one row per reservation: fecha, hora, nombre, teléfono, personas, mesas, estado, origen. Staff with the agenda permission already see these fields. It uses `;` as separator and a UTF-8 BOM so Excel in Spanish opens it correctly.
- L4. Slice boundary: T1 b353534 + T2 6d049fe + T3 exceed ~400 authored lines (≈860 before docs); owner chooses the delivery shape (single PR or chained) when publishing. guia-de-uso.md section pending: the file is not on this branch.
