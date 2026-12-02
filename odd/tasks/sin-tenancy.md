# Feature: sin-tenancy (remove multi-tenancy from the project docs)

Decision by the owner: one bar per repo (fork per client), no tenant in the data. Docs only; code already has no tenancy (the tenancy work is archived in tag `archive/tenancy`).
Branch: `feature/project-scaffold`. Read everything until `## Log`. Docs are written in Rioplatense Spanish: keep that language and tone.

## Specs

- S1 (user, verbatim): "vamos a quitar el tenancy. cuando otra empresa lo necesite se clona el repo y listo, usamos este como main y desps solo es cambiar la estetica y credenciales"
- S2 (user choices): "Fork del repo por cliente" / "Archivarla con un tag" / "Sí, todo" (update all documentation to remove tenancy from the whole project).
- S3: New `docs/decisiones/ADR-008-un-bar-por-repo.md` (same ADR format as the others; date 17/11/2026) that supersedes ADR-001 and ADR-006: context, the owner's decision (quote S1), alternatives (keep tenancy / same repo with one deploy per bar / fork per client), decision = fork per client, honest consequences (fixes must be ported by hand to every fork — the reason ADR-001 had rejected it; `bars/<bar>/` + `BAR_ID` stay as the place to change brand; credentials per fork; no `tenantId`, no tenancy wrappers; identity/permission checks still required and are defined by `roles-y-acceso`). Mention the archived tag `archive/tenancy`.
- S4: ADR-001 and ADR-006 get `Estado: reemplazada por ADR-008 (17/11/2026)` without rewriting their bodies; `docs/decisiones/README.md` index updated.
- S5: `docs/features/tenancy.md` marked as descartada (header note pointing to ADR-008), body kept for history; `docs/features/README.md` removes it from the plan/order and fixes every dependency that pointed to tenancy.
- S6: `docs/modelo-datos.md` without `tenantId` nor `tenants`/`memberships`-per-tenant: the bar configuration that lived in `tenants` (nombre, zona horaria, moneda, módulos habilitados, configuración: horarios, reglas de puntos, reservas, viandas, límites de descuento) moves to a single-row `configuracion` table (state it as the replacement); `users` loses `activeTenantId`; roles/permissions are per user for the single bar (keep `roles` without `tenantId`; a user↔role link without tenant); indices no longer start with `tenantId`.
- S7: `docs/arquitectura.md`, `docs/testing.md` (no two-tenant fixture), `docs/producto.md`, ADR-005 and `docs/features/project-scaffold.md` (wording "del tenant" → "del bar"; RF/R numbers unchanged), ADR-007 and `docs/features/roles-y-acceso.md` (drop tenant/membership-per-tenant/selectTenant/suspended-tenant parts; roles-y-acceso now owns the identity/permission wrappers, e.g. `authQuery`/`authMutation` resolving user + permissions server-side), and every feature spec that mentions tenant/tenancy/`tenantId` (caja-diaria, carta-admin, carta-publica, mesas-y-sesiones, pagos-mercadopago, promos, puntos, recibo-pdf, reportes): remove tenant wording and tenancy dependencies, keeping each spec's real business rules. "Credenciales de integraciones por tenant" → per deployment/fork.
- S8: Do not invent new business rules. Where removing tenancy leaves a real open question, add it to that spec's "Decisiones pendientes" instead of deciding.

## Tasks

- [x] T1 — S1–S8: rewrite docs. Route: gentle-ai-worker. Commit: (this commit)

## Log

- L1 (user, verbatim): S1 and S2 above. Parent pushed back once (fork per client means porting fixes by hand; recommended same repo + one deploy per bar); the user chose fork per client.
- L2 (evidence): branch feature/tenancy (unpushed) archived as tag `archive/tenancy` (82ba8f9) and deleted; Convex dev deployment hidden-elk-811 re-synced to the scaffold (tenancy tables/indexes removed); 54 tests green.
- L3 (evidence): docs rewritten; `grep -rniE "tenant|tenancy" docs` only hits ADR-001, ADR-006, ADR-008, features/tenancy.md (descartada) and the decisiones index; npm test 54/54. New pending decisions: pagos-mercadopago (where each fork stores integration credentials), project-scaffold (how the initial `configuracion` row is created). roles-y-acceso now owns the identity wrappers (authQuery/authMutation/... names to confirm when implemented).

