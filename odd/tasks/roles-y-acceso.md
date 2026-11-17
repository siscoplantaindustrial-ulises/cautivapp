# Feature: roles-y-acceso

Source spec: `docs/features/roles-y-acceso.md` + `docs/decisiones/ADR-007-roles-y-acceso.md` (E1–E7, R3/R4 rules, S5), `docs/arquitectura.md` (## Permisos, matrix), `docs/modelo-datos.md` (users, memberships, roles), `docs/decisiones/ADR-008-un-bar-por-repo.md` (no tenancy).
Branch: `feature/roles-y-acceso` (from `feature/project-scaffold`). Read everything until `## Log`.

## Specs

- S1 (§1): "Que cada persona vea y haga solo lo que sus permisos habilitan, verificado en el servidor."
- S2 (§2): "Ingreso con Clerk: Google o código por email."
- S3 (§2): "Membresías del personal con rol: mozo, encargado, cocina, dueño." / "Roles como conjuntos de permisos granulares (matriz en `docs/arquitectura.md`), editables por el dueño."
- S4 (§2): "Helper `can(ctx, permiso)` y `require(ctx, permiso)`." (`requirePermission` in arquitectura)
- S5 (§2, E7): "Wrappers de identidad y permiso (`authQuery`, `authMutation`, `authAction` e `internal*`) que resuelven el usuario y sus permisos efectivos en el servidor antes del handler (ADR-007, E7)." Plus `publicQuery`, `internalRecord*`, permission markers `"member"`/`"none"`, lint + test that fail on an unwrapped exported function.
- S6 (§2, RF1): "Alta, edición y desactivación del personal desde el panel." / "El dueño invita personal por email y le asigna rol."
- S7 (§2, RF3, R6, R7): "Registro de clientes con consentimiento de privacidad (versión y fecha)." / "El cliente puede ver, corregir y pedir la eliminación de sus datos." / "Registrarse como cliente exige aceptar la política de privacidad vigente." / "Eliminar un cliente anonimiza sus datos personales y conserva pagos y auditoría." Rewritten by L6: on deletion, besides anonymizing the customer row (payments/audit references kept), the `users` row and the Clerk account are deleted too — unless the person is also staff (active/invited/deactivated membership), in which case both stay.
- S8 (§2, RF2): "Navegación adaptada al rol." / "Cada rol ve solo las secciones que su permiso habilita."
- S9 (§2, S5 of ADR-007): "Comando de inicialización del primer dueño." → `bootstrapOwner({ email })` internal mutation (CLI only).
- S10 (R1): "Toda query y mutation que no sea pública exige un permiso concreto, no un nombre de rol."
- S11 (R2): "Solo quien tenga `users.manage` crea, edita o desactiva personal."
- S12 (R3 + ADR-007 three rules): "Nadie puede darse a sí mismo un permiso que no tiene." Exact messages: "No podés otorgar permisos que no tenés." / "No podés modificar tu propia membresía." / "No podés modificar a alguien con más permisos que vos."
- S13 (R4): "Debe existir siempre al menos un dueño activo." → `INVALID_TRANSITION` "Tiene que quedar al menos un dueño activo.", evaluated before R3.
- S14 (R5): "Un usuario desactivado pierde el acceso en su siguiente llamada."
- S15 (§6): "Email válido, rol existente, permisos dentro del catálogo." (`INVALID_INPUT`; duplicates `CONFLICT`)
- S16 (§8): "Membresía: `invitada` → `activa` ↔ `desactivada`." Activation by `ensureUser` only with `emailVerified === true` (E1, E2).
- S17 (§9, E4): "Sin permiso: mensaje \"No tenés permiso para esto\" y registro del intento." (structured log `access_denied`, ids only, until auditoria)
- S18 (E6): default roles `mozo`, `encargado`, `cocina`, `dueno` per matrix; `dueno` is a system role, not editable: "El rol Dueño es de sistema y no se puede editar."
- S19 (§11 scenarios, verbatim): "Mozo llama a una mutation de precios → rechazada." / "Encargado intenta asignarse `users.manage` → rechazado." / "Desactivar al único dueño → rechazado." / "Usuario desactivado con sesión abierta → rechazado en la siguiente acción." / "Cliente pide eliminación → datos anonimizados, pagos intactos." Criterion: "Reglas con test; probado con un usuario de cada rol."

Out of scope (§3): "Acceso de mesa del invitado (mesas-y-sesiones)."

## Tasks

- [x] T1 — Entrega 1 (backend permisos y personal): S1, S3–S5, S9–S19 except customer parts. Schema users/memberships/roles, permission catalog, wrappers + markers + lint + coverage test, `ensureUser`, staff:* and roles:* functions, `bootstrapOwner`, default roles seeding. Route: gentle-ai-worker. Commit: d14479c, 3237d6d
- [x] T2 — Entrega 2 (clientes, backend only): S7, S19 scenario 5 — customer registration with privacy consent (version + date), view/correct own data, request deletion → anonymize keeping payments/audit. Surfaces: convex/** only. Route: gentle-ai-worker (parallel with T3). Commit: 6b4f07b
- [x] T3 — Entrega 3 (UI staff): S2, S6, S8 — Clerk sign-in page (Google + email code), `ensureUser` on login, Next 16 `proxy.ts` protecting /mozo /cocina /panel, nav filtered by permission, panel screens for staff (list, invite, change role, deactivate/reactivate, revoke, extra permissions) and roles (list, create, update). No convex/** edits. Route: gentle-ai-worker (parallel with T2). Commit: 562ea24
- [x] T3b — Customer "Mi cuenta" UI (RF3: ver, corregir, pedir eliminación; registro con consentimiento) + full deletion per L6 (Next server action: Convex requestDeletion as the user, then Clerk `users.deleteUser`; Convex deletes the `users` row when not staff). Route: gentle-ai-worker (with T5). Commit: 54cce1d, 2109e77
- [x] T5 — L6: Clerk UI in Spanish (`@clerk/localizations` esES) and per-role landing after sign-in (owner/panel permissions → /panel, mozo → /mozo, cocina → /cocina, customer → /). Route: gentle-ai-worker (with T3b). Commit: 1efb919
- [x] T4 — Verify (Risk item 2: auth/permissions). Route: gentle-ai-verify + worker fixes. Commit: fe77026

## Log

- L1 (user, verbatim): "no hace falta. arranca a laburar con auditoria" → parent flagged auditoria depends on roles-y-acceso; user chose "Primero roles-y-acceso, después auditoría (recomendado)".
- L2 (context): tenancy discarded (ADR-008); archived tag `archive/tenancy` holds reusable patterns (wrapper markers via non-enumerable property, coverage test with import.meta.glob over /convex/**, R1 validator walk, convex-test fixture with multi-dot filenames). Reuse ideas, not tenancy semantics.
- L3 (evidence): T1 done — 142 tests (88 new), eslint/typecheck clean; deviations appended to ADR-007 (bare `{code}` for INVALID_INPUT/NOT_FOUND/CONFLICT/UNAUTHENTICATED; missing roleId → NOT_FOUND; activation drops email; extra INVALID_TRANSITION uses). Wrapper names: authQuery/authMutation/authAction/internalAuth*/internalRecord*/publicQuery; identity-level: users:ensureUser, bootstrap:bootstrapOwner, _lib/resolve:resolveForAction, resolveRecordForAction; "member": users:me.
- L4 (evidence): T2+T3 done. 196 unit tests, 40 e2e, eslint/typecheck clean. T2 added userQuery/userMutation/customerMutation wrappers (markers "user"/"customer"), customers:register/me/update/requestDeletion, customers:currentPolicy (publicQuery); pending decisions added to spec (policy text/version location; users row/Clerk account after anonymization). T3: /ingresar (Clerk SignIn, brand-themed), proxy.ts (only when Clerk configured), ensureUser once per session, nav filtered by permission (mapping in copy.ts), /panel/usuarios and /panel/roles. Not exercised with a live Clerk session. Human items: Clerk dashboard (Google + email code, redirect URLs), Spanish Clerk UI needs @clerk/localizations (new dependency, not added), post-login landing is /panel.
- L5 (evidence): gentle-ai-verify on T1–T3: no blockers. Fixed in fe77026: roles:update checks every holder's effective permissions (R3 rule 3, RED observed), ensureUser updates email only when verified (RED observed), reactivate-dueno test. 200 tests green. Open: S2 not verifiable without a live Clerk session; R7 users row/Clerk account after anonymization = pending product decision (spec); APP_ENV defaults to development (docs/entornos.md) so production must set APP_ENV=production (already set in Vercel).
- L6 (user, verbatim): "el mail es ulisessbaretta@gmail.com / pone clerk en español / si, cada rol cae en su / correspondiente / se borra todo lo del cliente que da la baja" — answers to: Clerk in Spanish (new dependency OK), landing per role, delete users row + Clerk account on customer deletion. Parent interpretation stated to the user: payments/audit stay (accounting), only personal data/account go; staff who are also customers keep users row + Clerk account. bootstrapOwner run on DEV for that email (membership invitada, role dueno; 4 roles seeded).
- L7 (evidence): T3b/T5 done (233 → 252 tests, 44 e2e). gentle-ai-verify on deletion (risk items 1, 2): two majors (NOT_FOUND treated as "already deleted" → Clerk delete; invitada-by-email not counted as staff). Fixed in 2109e77: requestDeletion is identity-level, never NOT_FOUND, staff = membership by userId OR membership by email OR same-email users row with membership; Clerk deleted only on explicit esPersonal === false (RED observed for each). Not exercised with a live Clerk session.

