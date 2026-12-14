# Venta rápida

New admin panel section to count bar sales after table service ends (~12:30): tap a menu item to add it, see totals, close with a printable/downloadable list, and keep a sales history.
Phase 1 (done) was an interactive canvas prototype; phase 2 implements the chosen artboard `design/venta-rapida/03-grilla-y-ticket.html` (visual spec; tokens from `design/system.md`) on branch `feature/venta-rapida`.

## Specs

- S1: "nueva seccion en el panel de admin que se llame venta rapida, van a estar los items de la carta y sus precios"
- S2: "no necesitamos todo el flujo de cobro y etc, es simplemente un contador, haces click en el producto/imagen y se suma al total con su precio"
- S3: "al pie debe figurar el total vendido y la cantidad de items"
- S4: "un boton que diga cerrar y muestre el listado de lo vendido, tiene que poder ser descargado y/o impreso"
- S5: "debe haber un historial de ventas claramente tambien"
- S6: "usa el canvas antes de implementar, asi probamos el funcionamiento"
- S7 (L3): corrections "−1 / Deshacer último" — "Sí, dejarlos"
- S8 (L3): export of the sold list — "Imprimir + CSV + PDF"
- S9 (L3): a sales shift starts — "Con un botón \"Abrir\""
- S10 (L4): chosen design — "design/venta-rapida/03-grilla-y-ticket.html" ("C · Grilla + ticket en vivo (escritorio)")

## Tasks

- T1 [S1-S6] Interactive design prototype in `design/venta-rapida/` (design system sync + directions) — route: gentle-ai-worker — done — commit: a3ec667 (brand literals removed so lib/brand/literals.test.ts passes)
- T2 [S1-S3, S5, S7, S9] Convex backend: shift (turno) model, open/add/remove/undo/close mutations, current-shift + history queries, panel permission guard — route: gentle-ai-worker — Risk: item 2 (new permission guard) — done — commit: 5113167 — independent verify: PASS (gentle-ai-verify; advisory: add deactivated-member rejection test)
- T3 [S1-S3, S7, S9, S10] Panel page `/panel/venta-rapida`: nav entry, "Abrir" state, product grid with category filter, live ticket with −/+ and Deshacer, footer total + item count — route: gentle-ai-worker — done — commit: eb70c86 (+ 43619fa deactivated-staff test for T2)
- T4 [S4, S5, S8, S10] "Cerrar": sold list with Imprimir / CSV / PDF; Historial view with detail and the same exports — route: gentle-ai-worker — done — commit: 31a24e7
- T5 [S1-S9] User docs (docs/guia-de-uso or equivalent) + design handoff "implemented" — route: gentle-ai-worker — commit: pending (docs written, see L8)

## Log

- L1 (user, original request): "necesito generar una nueva seccion en el panel de admin que se llame venta rapida, van a estar los items de la carta y sus precios, es mas que nada porque luego de las 12:30 aprox ya no se usa mas el tema mesa y mozos, la gente va directo a la barra y no tenemos manera de llevar un registro de cuanto y que se vende. no necesitamos todo el flujo de cobro y etc, es simplemente un contador, haces click en el producto/imagen y se suma al total con su precio, al pie debe figurar el total vendido y la cantidad de items, y un boton que diga cerrar y muestre el listado de lo vendido, tiene que poder ser descargado y/o impreso y debe haber un historial de ventas claramente tambien, usa el canvas antes de implementar, asi probamos el funcionamiento"
- L2 (design): design/venta-rapida/ created with artboards 01-grilla-visual, 02-lista-compacta-celular, 03-grilla-y-ticket ; design system synced to design/system.md
- L3 (user decisions): keep "−1 / Deshacer último" corrections: "Sí, dejarlos"; export: "Imprimir + CSV + PDF"; shift start: "Con un botón \"Abrir\""; artboard choice pending: "aun no me mostraste como quedan las opciones"
- L4 (handoff): user handed off "Implement the design artboard design/venta-rapida/03-grilla-y-ticket.html" — chosen artboard 03-grilla-y-ticket; 01-grilla-visual and 02-lista-compacta-celular are alternatives. Branch feature/venta-rapida created from feature/recibo-mesa HEAD 121a8ad (stacked).
- L5 (T2 backend): convex/ventaRapida.ts API `abrir`, `agregar{productId}`, `quitar{productId}`, `deshacer`, `cerrar` (mutations), `actual`, `carta`, `historial{paginationOpts}`, `detalle{turnoId}` (queries); table `ventaRapidaTurnos` (lines with price snapshot + undo log), permission `quickSales.manage` (encargado + dueño; others via role/extra). Decisions: agotado products can be sold (flagged `disponible:false`), inactive/hidden-category products NOT_FOUND; empty shift may be closed; no audit rows (would need copy.ts texts); typecheck needs the `quickSales.manage` label in bars/la-cautiva/copy.ts (permisos.etiquetas), outside T2 surfaces.
- L6 (T3 panel page): `/panel/venta-rapida` (app/panel/venta-rapida/page.tsx under `RequierePermiso quickSales.manage`) with components/venta-rapida/ (pantalla container on `actual`/`carta`, estado-sin-turno, grilla-carta, ticket-vivo), texts in bars/la-cautiva/textos-venta-rapida.ts, helpers in lib/venta-rapida/resumen.ts, nav entry "Venta rápida" (panel.nav, icon `caja`), `quickSales.manage` in PERMISOS_DE_PANEL. S1-S3 S7 S9 S10 covered; "Cerrar" calls the optional `alCerrar` prop of `PantallaVentaRapida` (placeholder for the T4 dialog); no history/close flow. Mutation errors use `useAccion`/`Avisos` (inline alert); success is announced in an aria-live region. Page not rendered signed-in (Clerk redirects, 307 like other panel pages); covered by unit tests only, no e2e (panel needs Clerk + live Convex).
- L7 (T4 close/exports/history): Cerrar → native `<dialog>` preview (components/venta-rapida/dialogo-cierre.tsx) → `cerrar` → final listado loaded via `detalle(turnoId)` (real closedAt) with Imprimir (reuses `data-imprimible` print rule in globals.css) / CSV (lib/venta-rapida/csv.ts, `;` + BOM, pesos `1500,50`) / PDF (lib/venta-rapida/pdf.ts, A4 Helvetica, multi-page, reuses `sanitizar` from lib/recibos/pdf) / Volver; file names `venta-rapida-YYYY-MM-DD_HHmm.ext` in the bar zone; historial at `/panel/venta-rapida/historial` (usePaginatedQuery, "Cargar más", detail in-page with the same exports) under `quickSales.manage`; Vender/Historial tabs on both screens; nav entry moved after "Carta"; `PantallaVentaRapida` now takes `nombreBar` (PDF header) and no longer has `alCerrar`. a confirmed close holds a `cierre` state (`vistaPantalla`, lib/venta-rapida/vista.ts) so Abrir never flashes before the final listado; `detalle` failures are caught by `LimiteDetalle` (inline error + Volver); CSV text cells starting with `= + - @ tab CR` get a leading `'`. S4 S5 S8 S10 covered; no e2e (panel needs Clerk + live Convex), unit tests only.
- L8 (T5 docs): wrote docs/features/venta-rapida.md (S1-S9 flow, rules, API, limits), registered it in docs/features/README.md (table, note, Mermaid source: dependencias.svg NOT regenerated, needs `npx -y @mermaid-js/mermaid-cli` per the README), added `ventaRapidaTurnos` to docs/modelo-datos.md and `quickSales.manage` to the permission table in docs/arquitectura.md; docs/testing.md left unchanged (no per-feature test list). caja-diaria.md untouched (documented as independent in venta-rapida §15). Checks: lib/brand/literals.test.ts, repo has no docs lint. Design handoff "implemented" not done (outside docs surfaces).
