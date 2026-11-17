# Feature: tenancy

Source spec: `docs/features/tenancy.md` + `docs/decisiones/ADR-006-tenancy.md`, `ADR-001-multi-tenancy.md`, `ADR-007-roles-y-acceso.md` (E1, E6), `docs/modelo-datos.md`, `docs/arquitectura.md` (Tenancy, Permisos), `docs/testing.md`.
Branch: `feature/tenancy` (stacked on `feature/project-scaffold`). Read everything until `## Log`.

## Specs

- S1 (§1): "Que ningún dato de un establecimiento pueda leerse ni modificarse desde otro."
- S2 (§2): "Tabla `tenants` con configuración y módulos habilitados." Fields per modelo-datos: "nombre, slug, zona horaria, moneda, estado (`activo`/`suspendido`), dominios, módulos habilitados, configuración". Plus minimal `users` (`tokenIdentifier`, `email`, `nombre`, `activeTenantId`), `memberships` (`tenantId`, `userId`, `email`, `roleId`, `permisosExtra`, `estado` `invitada`/`activa`/`desactivada`) and `roles` (`tenantId`, `clave`, `nombre`, `permisos`, `sistema`) — see L2.
- S3 (§2, RF1): "Wrappers `tenantQuery`, `tenantMutation`, `tenantAction` e `internal` equivalentes que resuelven tenant e identidad antes del handler." / "Toda función de negocio recibe el tenant ya resuelto por el wrapper." Plus `internalRecordQuery/Mutation/Action` and `publicTenantQuery` (ADR-006).
- S4 (§2, RF2, D1): "Resolución de tenant: membresía del usuario autenticado, acceso de mesa del invitado, o dominio/slug público para páginas sin sesión (carta)." / "Las páginas públicas resuelven el tenant por el host o el slug configurado." Guest access: `resolveGuestAccess` extension point that rejects until `mesas-y-sesiones` (D4).
- S5 (§2, R3): "Helper para validar que registros relacionados son del mismo tenant." / "Una relación entre registros de tenants distintos es rechazada."
- S6 (§2): "Fixture de tests con dos tenants."
- S7 (§2, §7): "Comando de alta de tenant (CLI interno), sin interfaz." / "Alta de tenant: solo desde CLI interno."
- S8 (R1): "El tenant nunca se toma de un argumento enviado por el cliente." (only exception: `publicTenantQuery` `slug`/`host`, D1)
- S9 (R2): "Toda tabla de negocio tiene `tenantId` y sus índices empiezan por él." (globals `tenants`, `users`; exceptions in `INDEX_EXCEPTIONS` with reason)
- S10 (R4): "Tareas programadas y webhooks resuelven el tenant desde el registro que procesan."
- S11 (R5, D3): "Un usuario puede tener membresía en más de un tenant; opera en uno a la vez, elegido y validado en el servidor." Active tenant in `users.activeTenantId`, set by `selectTenant(slug)`.
- S12 (§6, §10, §13): "Lint/test que falla si una función exportada de negocio no usa un wrapper de tenancy." / "Ninguna función de negocio sin wrapper."
- S13 (§8, D2): "Tenant: `activo` → `suspendido` → `activo`. Suspendido: solo lectura para el dueño, nada público." Owner = permission `settings.manage` (ADR-007 E6). Mutations, actions and public queries rejected (`TENANT_SUSPENDED` / `NOT_FOUND`).
- S14 (§9, D5): "Acceso cruzado responde como \"no encontrado\", sin revelar que el registro existe." → `ConvexError({ code: "NOT_FOUND" })`.
- S15 (§11 scenarios, verbatim): "Usuario del tenant A pide un pedido del tenant B por id → no encontrado." / "Mutación que intenta asociar un producto de B a un pedido de A → rechazada." / "Webhook con referencia de un pago de A procesado en contexto de A únicamente." / "Usuario con membresía en A y B no ve datos de B mientras opera en A." Criterion: "Las reglas R1 a R5 tienen test."

Out of scope (§3): "Panel global de establecimientos. Suscripciones." Also roles-y-acceso scope: `ensureUser`, full permission catalog, roles UI, `bootstrapOwner`, invitations.

## Tasks

- [x] T1 — S1–S15 (Convex side): schema, `convex/_lib/` wrappers + permissions minimum, identity functions (`selectTenant`, admin CLI), same-tenant helper, ESLint restriction, wrapper-coverage + R2 tests, two-tenant fixture + scenario tests. Route: gentle-ai-worker (context backstop). Commit: e8f1649, 7a74d5d
- [x] T2 — S4 (Next side): documented in ADR-006 (public pages pass the bar's configured slug; host supported); no Next code until `carta-publica` adds the first public page. Route: inline. Commit: e8f1649
- [x] T3 — Verify (Risk item 2: security/tenant isolation). Route: gentle-ai-verify + gentle-ai-worker fixes. Commit: 6f2798a

## Log

- L1 (user, verbatim): "listo. ahora vamos a laburar en tenancy"
- L2 (user decision): asked how to honour "solo lectura para el dueño" before roles-y-acceso exists; chose "Roles mínimos ya en tenancy (recomendado)": tenancy creates the `roles` table, seeds role `dueno` with `settings.manage` on tenant creation, and a `can()` helper (role.permisos ∪ membership.permisosExtra). roles-y-acceso later adds the full catalog, UI and `ensureUser`.
- L3 (parent decisions from docs): public pages pass the configured slug (bar config) — no host read needed in a one-instance-per-bar deploy (ADR-001), host stays supported in `publicTenantQuery`; tenant creation via `internalMutation` run with `npx convex run tenants/admin:createTenant`; role key `dueno` (ASCII, as ADR-007/arquitectura); a membership with `userId` and estado `invitada` or `activa` is valid, `desactivada` → `NOT_FOUND` (ADR-007); unauthenticated caller → `ConvexError({ code: "UNAUTHENTICATED" })` (no doc defines it; recorded in ADR-006).
- L4 (evidence): T1 worker: RED (missing ../schema, ../_lib/tenancy) → GREEN; `npm test` 11 files / 120 tests; eslint and typecheck clean; dev deployment hidden-elk-811 pushed. Deviations recorded in ADR-006 Consecuencias (CONFLICT/INVALID_ARGUMENT for createTenant, guest → NOT_FOUND, suspended non-owner read → TENANT_SUSPENDED, extra R2 exception memberships.by_email, host resolved by scan).
- L5 (delivery): feature/tenancy is stacked on feature/project-scaffold; deliver as its own PR after the scaffold PR (tenancy commits e8f1649 + 7a74d5d are the review slice; e8f1649 is high-risk item 2 and stands alone).
- L6 (evidence): gentle-ai-verify: no blockers; S1–S14 pass, S15 partial. Fixed in 6f2798a: R1 by validator type (any `v.id("tenants")` in args rejected at definition, RED observed), S13/S15/m3/R2 test gaps; residual risks (raw ctx.db, dynamic import, importable markWrapped) documented in ADR-006. 129 tests green, lint clean.

