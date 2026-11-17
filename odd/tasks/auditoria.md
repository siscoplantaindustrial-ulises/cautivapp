# Feature: auditoria

Source spec: `docs/features/auditoria.md` + `docs/modelo-datos.md` (`auditLog`), `docs/arquitectura.md` (Permisos: `audit.read`), `docs/decisiones/ADR-007-roles-y-acceso.md` (E4 and Consecuencias: points that move to `auditLog`), `docs/decisiones/ADR-008-un-bar-por-repo.md`.
Branch: `feature/auditoria` (from `main` at 4081086). Read everything until `## Log`.

## Specs

- S1 (§1): "Que toda operación sensible quede registrada y no pueda alterarse."
- S2 (§2): "Tabla `auditLog` de solo inserción." Fields (modelo-datos): "userId, acción, entidad, entidadId, antes, después, motivo, autorizadoPor" — "Sin edición ni borrado."
- S3 (§2): "Helper `audit(ctx, {accion, entidad, id, antes, despues, motivo, autorizadoPor})`."
- S4 (§2, RF2): "Pantalla de auditoría en el panel con filtros por fecha, usuario, acción y entidad." / "El dueño consulta el registro con filtros."
- S5 (RF1): "Las features registran: cambios de precio, descuentos, anulaciones, devoluciones, ajustes de caja, puntos y stock, cambios de permisos y configuración, aperturas y cierres de caja y mesa." Today only staff/roles/customer features exist: they register now; the rest register when each feature is built (catalog extended then).
- S6 (R1): "No existe mutation para editar ni borrar registros de auditoría."
- S7 (R2, §9): "El registro se escribe en la misma transacción que la acción auditada." / "Si falla la escritura de auditoría, falla la acción completa."
- S8 (R3): "Las acciones que la spec marca con motivo obligatorio fallan sin motivo."
- S9 (§6): "Acción y entidad dentro de un catálogo cerrado."
- S10 (§7): "`audit.read` para consultar. Escritura solo interna."
- S11 (§11, verbatim): "Acción auditada que falla después de auditar → ni acción ni registro (transacción)." / "Intento de llamar a una mutation de borrado → no existe."
- S12 (§13): "Crecimiento de la tabla: paginar siempre."

Out of scope (§3): "Exportación a sistemas externos."

## Tasks

- [x] T1 — S1–S3, S5–S12 (backend): `auditLog` schema + indices for the filters, closed catalog (acción, entidad, motivo obligatorio flag), `audit()` helper usable only inside mutations, paginated `audit:list` with filters guarded by `audit.read`, wire existing sensitive operations (staff:*, roles:*, bootstrapOwner, invitation activation in ensureUser, customer deletion), tests (incl. coverage test proving no edit/delete function touches auditLog). Route: gentle-ai-worker. Commit: 15b4e45
- [x] T2 — S4 (UI): `/panel/auditoria` with filters (fecha, usuario, acción, entidad), pagination, nav item gated by `audit.read`. Route: gentle-ai-worker after T1. Commit: 714efe3
- [x] T3 — Verify (Risk item 1: integrity of stored records; item 2: permission). Route: gentle-ai-verify + worker fixes. Commit: e659d02

## Log

- L1 (user, verbatim): "listo, push y merge y pasamos a auditoria" (PR #1 merged as 4081086 after fixing a CI-only unhandled-rejection test flake).
- L2 (parent decision, technical): rejected-permission attempts (ADR-007 E4) can NOT be written to `auditLog`: a Convex mutation that throws rolls back every write, including an audit insert. They stay in the structured `access_denied` log; record this in an ADR/Consecuencias. Successful sensitive operations are audited in the same transaction (R2).
- L3 (evidence): T1 in 15b4e45: 12-action closed catalog (none with mandatory motivo; R3 mechanism tested via test-only catalog), indices by_fecha/by_user/by_accion/by_entidad, audit:list (audit.read, paginated, newest first), wiring in staff/roles/bootstrap/ensureUser activation/customer deletion; source-scan test forbids non-insert writes to auditLog. 285 tests, vitest exit 0. RED observed only for wiring tests (infra tests written after code).
- L4 (evidence): gentle-ai-verify: S1–S3, S5–S12 met, S4 partial (user filter limited to loaded rows). Fixed in e659d02: `audit:actores` (audit.read, no emails), finite date bounds, `staff.discardInvitation` audited, deleted-actor test; docs note invitee emails kept in audit and short pages on non-indexed filter combos. 322 tests, vitest exit 0, 46 e2e. Not exercised with a live Clerk session.

