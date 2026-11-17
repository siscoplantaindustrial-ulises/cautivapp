# ADR-007: Roles y acceso del personal

Estado: aceptada, 16/11/2026

## Contexto
La spec `roles-y-acceso` (riesgo alto) agrega permisos granulares, alta del personal y reglas para que nadie se escale privilegios. Parte sobre ADR-006 (tenancy). Esta ADR cubre la Entrega 1 (backend de permisos y personal); registro de clientes y navegación por rol llegan en las entregas 2 y 3.

## Problema
Dar de alta usuarios sin webhook, invitar personal por email sin enviar mails todavía, y garantizar en el servidor que gestionar personal no permita escalar permisos ni dejar el tenant sin dueño.

## Alternativas
- Alta de usuarios por webhook de Clerk o por mutation al iniciar sesión.
- Invitaciones en una tabla `invitations` aparte o como membresías en estado `invitada`.

## Decisión
- **E1. `ensureUser`**: mutation de identidad que corre al iniciar sesión. Crea o actualiza `users` con email (minúsculas) y nombre de la identidad de Clerk. Sin webhook. Devuelve solo los datos del propio usuario.
- **E2. Invitaciones sin email**: `staff:invite` crea una membresía `invitada` con `email` normalizado y sin `userId`. `ensureUser` la pasa a `activa` (y le asigna el usuario) solo si Clerk marca el email como verificado (`emailVerified === true`). Un email no verificado nunca activa nada. Si el usuario ya tenía membresía en ese tenant, la invitación redundante se descarta: un usuario no tiene dos membresías en un tenant. Si no tenía tenant activo y queda con una sola membresía activa, `ensureUser` la elige.
- **Modelo de invitación elegido**: membresías `invitada` (`userId` y `email` opcionales) en lugar de una tabla `invitations`. Un solo lugar para estados (`invitada` → `activa` ↔ `desactivada`), listado y permisos; una tabla aparte duplicaría estados y habría que migrar al activar. Costo: `userId` opcional (el código que lo lee ya valida la membresía por `by_tenant_user`) y un índice entre tenants por email.
- **R2 de datos**: `memberships.by_email` (invitaciones pendientes de un email verificado, de identidad) se suma a `memberships.by_user` en `INDEX_EXCEPTIONS`. `by_tenant_email` y `by_tenant_role` empiezan por `tenantId`. `users.by_email` es de una tabla global.
- **E4. Intentos sin permiso**: log estructurado en Convex (`access_denied`, solo ids, sin datos personales) para rechazos por permiso y por R3. Cuando exista `auditoria`, los rechazos y los cambios de roles, permisos y estados de personal pasan a `auditLog`; el código ya marca esos puntos.
- **E6. Roles por defecto**: `mozo`, `encargado`, `cocina` y `dueno` según la matriz. `dueno` es rol de sistema (todos los permisos) y no se edita (`FORBIDDEN`, "El rol Dueño es de sistema y no se puede editar."). La regla de tenant suspendido (D2 de ADR-006) usa `settings.manage` en vez de `rol === "dueño"`.
- **Gestión** (permiso `users.manage`, tenant desde la identidad, ids de otro tenant → `NOT_FOUND`): `staff:list`, `invite`, `changeRole`, `deactivate`, `reactivate`, `revokeInvitation`, `setExtraPermissions`, `roles:list`, `create`, `update`. Validaciones: email válido, rol existente del tenant, permisos dentro del catálogo (`INVALID_INPUT`); duplicados → `CONFLICT`.
- **R3 (nadie se da un permiso que no tiene)**, tres reglas:
  1. Un actor solo otorga permisos que tiene efectivamente (rol ∪ extras): al crear o editar un rol, asignar un rol, invitar con un rol o fijar permisos extra. `FORBIDDEN`: "No podés otorgar permisos que no tenés."
  2. Nadie modifica su propia membresía (rol, permisos extra, estado). `FORBIDDEN`: "No podés modificar tu propia membresía."
  3. Nadie modifica a un miembro, ni edita un rol, con permisos que el actor no tiene (si no, un gestor podría desactivar o degradar a un dueño). `FORBIDDEN`: "No podés modificar a alguien con más permisos que vos." Esta regla es una decisión técnica de esta ADR, no está en la spec.
- **R4 (siempre un dueño activo)**: desactivar o cambiar de rol al último miembro activo con el rol `dueno` se rechaza con `INVALID_TRANSITION` ("Tiene que quedar al menos un dueño activo.") y no cambia datos. Se evalúa antes que R3, así que quien intente quitar al único dueño, incluido él mismo, recibe ese error. Una invitación `dueno` no cuenta como dueño activo.
- **R5**: lo cumple el wrapper: la membresía se lee en cada llamada; desactivada, la siguiente llamada responde `NOT_FOUND`.
- **S5. `tenants/admin:bootstrapOwner({ slug, email })`**: mutation interna (solo CLI) que crea la membresía `invitada` con rol `dueno`. Rechaza con `INVALID_TRANSITION` si el tenant ya tiene un dueño activo o invitado. El dueño queda activo en su primer inicio de sesión con email verificado.
- **Marcadores de permiso**: `"member"` = cualquier miembro activo (lista fijada por un test; hoy solo `currentTenant`). `"none"` = funciones sin miembro (procesadores de registros, `publicTenantQuery`).

## Justificación
Sin dependencias nuevas ni webhook. Verificar el email en Clerk evita que alguien reclame una invitación ajena con un email no verificado. Las reglas R3 y R4 se aplican en el servidor, con tests que verifican que los datos no cambian al rechazar.

## Consecuencias
- Hasta que `auditoria` exista, los cambios de personal y roles no quedan en `auditLog`, solo los rechazos en el log.
- Las invitaciones no envían email: el dueño avisa a la persona. Un email de invitación (Resend) queda para más adelante.
- Revocar una invitación borra la fila; no hay historial de invitaciones hasta `auditoria`.
- Cocina ve pedidos "sin montos": esa restricción la implementa `pedidos`, aquí solo tiene `orders.read`.
- Una membresía `invitada` sembrada con `userId` (caso de tests de tenancy) sigue siendo válida; no se activa por email.
