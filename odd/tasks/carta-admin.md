# Feature: carta-admin

Source spec: `docs/features/carta-admin.md` + `docs/modelo-datos.md` (categories, products, modifierGroups, modifierOptions, productionSectors, configuracion), `docs/arquitectura.md` (Permisos, Dinero), `docs/features/auditoria.md` + ADR-007 (wrappers, audit catalog), ADR-008.
Branch: `feature/carta-admin` (from `main` at 422518e). Read everything until `## Log`.

## Specs

- S1 (§1): "Que el dueño cargue y mantenga la carta completa desde la PC."
- S2 (§2, RF1, RF2): "Categorías con orden." / "CRUD de categorías, productos, grupos y opciones." / "Reordenar categorías y productos."
- S3 (§2): "Productos: nombre, descripción, precio, categoría, etiquetas (sin TACC, vegetariano, clásico de la casa), sectores de producción, foto opcional, modelo 3D opcional (solo campo), activo."
- S4 (§2): "Grupos de variantes con mínimo y máximo, opciones con precio adicional."
- S5 (§2, R6, §8): "Agotado en el día y vuelta a disponible." / "\"Agotado\" vence solo al cierre del día del bar, salvo que se elija \"hasta nuevo aviso\"." / "Producto: `activo` ↔ `inactivo`; disponibilidad: `disponible` ↔ `agotado`."
- S6 (§2, RF3, R2): "Aumento por porcentaje sobre una categoría o toda la carta, con vista previa." / "Aumento masivo con vista previa de antes y después." / "El aumento masivo redondea a la unidad configurada del bar (por defecto $10)."
- S7 (§2, §6): "Subida de fotos a Convex File Storage." / "imagen jpg/png/webp hasta 5 MB."
- S8 (R1): "Precios en centavos enteros, mayores a cero."
- S9 (R3): "Todo cambio de precio queda en auditoría."
- S10 (R4): "Un producto con ventas no se borra: se desactiva."
- S11 (R5): "Cambiar la carta no modifica ítems de pedidos existentes."
- S12 (§6): "Nombre requerido; mínimo ≤ máximo en grupos; precio adicional ≥ 0; imagen jpg/png/webp hasta 5 MB."
- S13 (§7): "`products.write` para editar; `products.availability` para agotado."
- S14 (§9): "Conflicto de edición simultánea: gana la última, con aviso."
- S15 (§11, verbatim): "Aumento del 12 % sobre una categoría con redondeo." / "Desactivar un producto con ventas; intentar borrarlo." / "Cocina marca agotado; al día siguiente vuelve a estar disponible."
- S16 (§10): "Reglas con test; carta real de La Cautiva cargada en staging."

Out of scope (§3): "Stock por unidades (stock). Recetas."

## Tasks

- [x] T1 — S1–S15 backend: `configuracion` single row (defaults from L2), `productionSectors`, categories/products/modifierGroups/modifierOptions with CRUD + reorder, availability, mass increase preview/apply with rounding, photo upload + validation, price-change audit, delete-vs-deactivate, last-write-wins notice. Route: gentle-ai-worker. Commit: f4d846d, 47f45fe
- [x] T2 — S1–S7, S13, S14 UI: `/panel/carta` (editor for products.write, availability toggles for products.availability), variants editor, photo upload, mass increase with preview. Route: gentle-ai-worker after T1. Commit: b34b6bd
- [x] T3 — Verify (Risk item 1: bulk rewrite of stored prices). Route: gentle-ai-verify (backend) + fixes. Commit: 5c11f6d
- [ ] T4 — S16: load the real menu in staging (needs the menu from the owner). Route: inline/human. Commit: —

## Log

- L1 (user, verbatim): "seguimos con carta-admin"
- L2 (user decisions): sectores de producción = "Cocina, parrilla y barra"; the bar's day ends at "04:00" (agotado expires at the next 04:00 in the bar's time zone). Defaults for `configuracion`: zonaHoraria America/Argentina/Buenos_Aires, moneda ARS, redondeo de aumentos $10 (1000 centavos), cierre del día 04:00. Settings UI is out of scope (Configuración feature); reading falls back to these defaults when the row does not exist.
- L3 (parent decision): `orderItems` does not exist yet (pedidos-core). R4 "con ventas" is answered by a single `_lib` hook (`productoTieneVentas`) that returns false until pedidos-core implements it against `orderItems`; tested through a test-only table. R5 needs no code here (pedidos snapshots items) — record in docs.
- L4 (evidence): T1 done — 441 tests, vitest exit 0, typecheck/eslint clean (parent added the two audit labels to copy.ts). Design: rounding nearest half-up to redondeoCentavos; porcentaje non-zero in [-90, 100], ≤2 decimals; increase covers product prices only; agotado sentinel SIN_VENCIMIENTO = MAX_SAFE_INTEGER; `version` + `versionVista` → `{sobrescribio}`; `asignarFoto` is an action (bad uploads deleted only if <10 min old and unused); sectors seeded by bootstrapOwner and `sectores:asegurar`. Open: products without sectors allowed; `obligatorio` not tied to minimo; aplicarAumento has no guard against a stale preview.
- L5 (evidence): gentle-ai-verify on backend: S1–S15 met, no blockers. Fixed in 5c11f6d: aplicarAumento requires `esperado` (preview rows) and rejects CONFLICT on any drift (RED observed); redondeoCentavos falls back to 1000 if invalid. T2 UI in b34b6bd: /panel/carta (Carta nav item now products.read so cocina/encargado reach availability). 492 tests (vitest exit 0), 48 e2e; DEV deployment updated. Not exercised with a live session: photo upload, S14 notice, mass increase CONFLICT refresh, cocina/encargado gating.

