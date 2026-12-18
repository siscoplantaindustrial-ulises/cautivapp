# Eliminar entidades

Every panel entity that has "Desactivar" also gets "Eliminar"; Desactivar stays for temporary cases. Eliminar removes the row from every panel list and selector so deactivated rows stop cluttering the screen, while sales and session history stay intact.
Branch `feature/eliminar-entidades` (from `feature/llamador-fisico-e2e` 990f756); on close, merge into `staging`.

## Specs

- S1 (L1): "todo tiene su boton "desactivar" pero no "eliminar" necesito un boton eliminar pq sino tengo 800 articulos desactivados haciendo ruido visual."
- S2 (L1): "deja la opcion desactivar por si es algo temporal pero tiene que estar el boton eliminar."
- S3 (L1): "en todo lo que aplique: mesa, articulos, gateway de llamador, etc"
- S4 (L2): "cuando termines lo commiteas y mergeas a staging"
- S5 (agent decision, L3): rows that history references are soft-deleted, following the promos pattern (`schema.ts` `eliminada`/`eliminadaEn`/`eliminadaPor`, `promos.ts` `eliminar` + `viva()`, audit `promos.delete`). A soft-deleted row:
  - disappears from every panel list, selector, public carta, waiter/kitchen view and device lookup;
  - cannot be edited, reactivated or deleted again (NOT_FOUND);
  - stays readable by history (orders, sessions, calls, venta rápida shifts, audit).
  Rows with no references keep or get a hard delete. Each delete asks for confirmation in the UI and writes an audit entry.
- S6 (agent decision, L3): applies to:
  - products: today a product with sales gets CONFLICT. Instead, without sales it is hard-deleted as today, and with sales it is soft-deleted. The promo guard stays.
  - categories: soft-deleted products do not count as "has products". If the category still holds soft-deleted products, the category is soft-deleted.
  - tables (mesas): soft delete, same open-session guard as deactivation. Its llamador remotes are deleted with it.
  - salon sectors: soft delete, only when no live table uses it (CONFLICT otherwise).
  - llamador gateways (`waiterDevices`): hard delete (nothing references them), and the device then gets 401.
  - venta rápida atajos: soft delete; past shifts keep their lines.
  Out of scope:
  - staff memberships, because of the security and audit-actor risk (offered as a follow-up);
  - modifier options and llamador remotes, which already have Eliminar.

## Tasks

- T1 [S1-S3, S5, S6 salón] Tables, salon sectors and llamador gateways: backend eliminar mutations + filtering + audit + tests; Eliminar buttons in `pantalla-salon.tsx` and `llamador-fisico.tsx`; docs — route: gentle-ai-worker — Risk: item 1 — done — commit: 7cb82f5
- T2 [S1-S3, S5, S6 carta] Products and categories: eliminar soft/hard + filtering in every reader + tests; UI in `productos.tsx`/`categorias.tsx` (no more "only deactivate" dead end); docs — route: gentle-ai-worker — Risk: item 1, item 3 — done — commit: 2627137
- T3 [S1-S3, S5, S6 atajos] Venta rápida atajos: eliminar + filtering + tests + UI in `gestion-atajos.tsx`; docs — route: gentle-ai-worker — Risk: item 1 — done — commit: bd7689d
- T4 [S1-S6] Independent verify of T1-T3 — route: gentle-ai-verify — done — PASS S1-S3, S5, S6 (3 low findings: comandas.mesa/remotos read a deleted table by id; no sell path)
- T5 [S4] Merge into `staging` and push — route: parent — done — merge 890e4bd, CI run 49781054559 green

## Log

- L1: "necesito corregir algo que me molesta bastante, todo tiene su boton "desactivar" pero no "eliminar" necesito un boton eliminar pq sino tengo 800 articulos desactivados haciendo ruido visual. deja la opcion desactivar por si es algo temporal pero tiene que estar el boton eliminar. en todo lo que aplique: mesa, articulos, gateway de llamador, etc"
- L2: "cuando termines lo commiteas y mergeas a staging"
- L3: Exploration (gentle-ai-explore) found:
  - Products with sales get CONFLICT on Eliminar (`convex/products.ts:170`, `_lib/ventas.ts:18`). That is why the owner ends up with hundreds of inactive products.
  - Categories, modifier options and llamador remotes already have Eliminar.
  - Tables, salon sectors, gateways (`waiterDevices`) and atajos have only Desactivar.
  - Promos already soft-delete (`convex/promos.ts:268`).
  Decision S5/S6 taken by the agent.
- L4: Independent verify (T4) PASS on S1-S3, S5, S6; typecheck OK, lint 0 errors, npm test 187 files / 3448 tests passed. Slice boundary: one commit per entity group (7cb82f5, 2627137, bd7689d).
