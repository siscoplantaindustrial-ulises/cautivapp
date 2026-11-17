# ADR-007: Roles y acceso del personal

Estado: aceptada, 16/11/2026. Actualizada el 17/11/2026 por ADR-008: cada bar tiene su propio repo y su propia base, así que las decisiones ya no distinguen establecimientos.

## Contexto
La spec `roles-y-acceso` (riesgo alto) agrega permisos granulares, alta del personal y reglas para que nadie se escale privilegios. Define también los wrappers de identidad y permiso (ADR-008). Esta ADR cubre la Entrega 1 (backend de permisos y personal); registro de clientes y navegación por rol llegan en las entregas 2 y 3.

## Problema
Dar de alta usuarios sin webhook, invitar personal por email sin enviar mails todavía, y garantizar en el servidor que gestionar personal no permita escalar permisos ni dejar el bar sin dueño.

## Alternativas
- Alta de usuarios por webhook de Clerk o por mutation al iniciar sesión.
- Invitaciones en una tabla `invitations` aparte o como membresías en estado `invitada`.

## Decisión
- **E1. `ensureUser`**: mutation de identidad que corre al iniciar sesión. Crea o actualiza `users` con email (minúsculas) y nombre de la identidad de Clerk. Sin webhook. Devuelve solo los datos del propio usuario.
- **E2. Invitaciones sin email**: `staff:invite` crea una membresía `invitada` con `email` normalizado y sin `userId`. `ensureUser` la pasa a `activa` (y le asigna el usuario) solo si Clerk marca el email como verificado (`emailVerified === true`). Un email no verificado nunca activa nada. Si el usuario ya tenía membresía, la invitación redundante se descarta: un usuario no tiene dos membresías.
- **Modelo de invitación elegido**: membresías `invitada` (`userId` y `email` opcionales) en lugar de una tabla `invitations`. Un solo lugar para estados (`invitada` → `activa` ↔ `desactivada`), listado y permisos; una tabla aparte duplicaría estados y habría que migrar al activar. Costo: `userId` opcional (el código que lo lee ya valida la membresía por `by_user`) y un índice por email.
- **Índices**: `memberships.by_user`, `memberships.by_email` (invitaciones pendientes de un email verificado) y `memberships.by_role`; `users.by_token` y `users.by_email`.
- **E4. Intentos sin permiso**: log estructurado en Convex (`access_denied`, solo ids, sin datos personales) para rechazos por permiso y por R3. Cuando exista `auditoria`, los rechazos y los cambios de roles, permisos y estados de personal pasan a `auditLog`; el código ya marca esos puntos.
- **E6. Roles por defecto**: `mozo`, `encargado`, `cocina` y `dueno` según la matriz. `dueno` es rol de sistema (todos los permisos) y no se edita (`FORBIDDEN`, "El rol Dueño es de sistema y no se puede editar."). El código pide permisos, nunca el nombre de un rol (por ejemplo `settings.manage`, no `rol === "dueño"`).
- **Gestión** (permiso `users.manage`, usuario desde la identidad, ids inexistentes → `NOT_FOUND`): `staff:list`, `invite`, `changeRole`, `deactivate`, `reactivate`, `revokeInvitation`, `setExtraPermissions`, `roles:list`, `create`, `update`. Validaciones: email válido, rol existente, permisos dentro del catálogo (`INVALID_INPUT`); duplicados → `CONFLICT`.
- **R3 (nadie se da un permiso que no tiene)**, tres reglas:
  1. Un actor solo otorga permisos que tiene efectivamente (rol ∪ extras): al crear o editar un rol, asignar un rol, invitar con un rol o fijar permisos extra. `FORBIDDEN`: "No podés otorgar permisos que no tenés."
  2. Nadie modifica su propia membresía (rol, permisos extra, estado). `FORBIDDEN`: "No podés modificar tu propia membresía."
  3. Nadie modifica a un miembro, ni edita un rol, con permisos que el actor no tiene (si no, un gestor podría desactivar o degradar a un dueño). `FORBIDDEN`: "No podés modificar a alguien con más permisos que vos." Esta regla es una decisión técnica de esta ADR, no está en la spec.
- **R4 (siempre un dueño activo)**: desactivar o cambiar de rol al último miembro activo con el rol `dueno` se rechaza con `INVALID_TRANSITION` ("Tiene que quedar al menos un dueño activo.") y no cambia datos. Se evalúa antes que R3, así que quien intente quitar al único dueño, incluido él mismo, recibe ese error. Una invitación `dueno` no cuenta como dueño activo.
- **R5**: lo cumple el wrapper: la membresía se lee en cada llamada; desactivada, la siguiente llamada responde `NOT_FOUND`.
- **S5. `bootstrapOwner({ email })`**: mutation interna (solo CLI) que crea la membresía `invitada` con rol `dueno`. Rechaza con `INVALID_TRANSITION` si el bar ya tiene un dueño activo o invitado. El dueño queda activo en su primer inicio de sesión con email verificado.
- **E7. Wrappers de identidad y permiso** (reemplazan a los wrappers por establecimiento que se descartaron, ADR-008): `authQuery`, `authMutation`, `authAction` y sus versiones `internal*` resuelven en el servidor el usuario y sus permisos efectivos antes del handler y exigen declarar `permission`. `publicQuery` (carta pública) y los procesadores de registros (`internalRecord*`, jobs y webhooks) no tienen usuario. Un lint y un test fallan si una función exportada de negocio no usa wrapper.
- **Marcadores de permiso**: `"member"` = cualquier miembro activo (lista fijada por un test). `"none"` = funciones sin miembro (procesadores de registros, `publicQuery`).

## Justificación
Sin dependencias nuevas ni webhook. Verificar el email en Clerk evita que alguien reclame una invitación ajena con un email no verificado. Las reglas R3 y R4 se aplican en el servidor, con tests que verifican que los datos no cambian al rechazar.

## Consecuencias
- Hasta que `auditoria` exista, los cambios de personal y roles no quedan en `auditLog`, solo los rechazos en el log.
- Las invitaciones no envían email: el dueño avisa a la persona. Un email de invitación (Resend) queda para más adelante.
- Revocar una invitación borra la fila; no hay historial de invitaciones hasta `auditoria`.
- Cocina ve pedidos "sin montos": esa restricción la implementa `pedidos`, aquí solo tiene `orders.read`.
- Una membresía `invitada` sembrada con `userId` (caso de tests) sigue siendo válida; no se activa por email.
- Implementación de la Entrega 1 (detalles que la ADR no fijaba):
  - Nombres: wrappers `authQuery`/`authMutation`/`authAction`, `internalAuth*`, `internalRecord*` y `publicQuery` en `convex/_lib/wrappers.ts`; funciones de identidad `users:ensureUser`, `users:me` (marcador `"member"`, para la navegación) y `bootstrap:bootstrapOwner`.
  - Códigos extra: `UNAUTHENTICATED` (sin identidad), `INVALID_TRANSITION` también para transiciones de estado inválidas (por ejemplo desactivar a quien no está activo) e `INTERNAL` (datos corruptos). Solo los `FORBIDDEN` de las reglas, `INVALID_TRANSITION` de R4 y el rechazo de permisos llevan mensaje; el resto responde solo `{ code }`.
  - Un `roleId` que no existe responde `NOT_FOUND` (regla de ids inexistentes), no `INVALID_INPUT`.
  - Orden de las comprobaciones en la gestión: validaciones (`INVALID_INPUT`), ids (`NOT_FOUND`), R4, regla 2 (propia membresía), regla 3 (más permisos), regla 1 (otorgar), y al final conflictos y transiciones.
  - Al activar una invitación se quita `email` de la membresía: el índice `by_email` solo contiene invitaciones pendientes.
  - `ensureDefaultRoles` es idempotente: crea los roles que faltan, no pisa lo que el dueño editó y mantiene `dueno` con todos los permisos del catálogo.
  - El log `access_denied` incluye `reason` (`missing_permission`, `grant_not_held`, `self_membership`, `higher_permissions`, `system_role`), `userId`, `membershipId` y, si aplica, `permission` o `targetId`.
  - Editar un rol aplica la regla 3 (permisos actuales del rol) y la regla 1 (permisos nuevos); la regla 2 no aplica porque un rol no es una membresía.
- Implementación de la Entrega 2 (clientes, backend):
  - `customers` sin `tenantId`: `userId` opcional (índice `by_user`), `nombre`, `telefono` y `email` opcionales, `consentimiento` (`version`, `fecha`), `actualizadoEn` y `anonimizadoEn`. Cliente y membresía son independientes: un mozo puede registrarse como cliente y un cliente no obtiene ningún permiso.
  - Wrappers nuevos de nivel cliente, porque un cliente no es personal y `authQuery` exige membresía: `userQuery`/`userMutation` (marcador `"user"`: cualquier usuario con sesión) y `customerMutation` (marcador `"customer"`: cliente registrado y no anonimizado). Resuelven el usuario y el cliente desde la identidad, nunca leen membresía ni permisos y no reciben ids: solo actúan sobre los datos propios. El test de cobertura fija las listas exactas de cada marcador (`customers:me` y `customers:register` con `"user"`; `customers:update` y `customers:requestDeletion` con `"customer"`) y la de `publicQuery` (`customers:currentPolicy`).
  - Política vigente (R6): los docs no dicen dónde vive; es la constante `PRIVACY_POLICY_VERSION` (`"v1"`) en `convex/_lib/privacy.ts`, sin texto legal. Pregunta agregada a "Decisiones pendientes" de la feature. Registrarse con otra versión (vieja, futura o vacía) responde `INVALID_INPUT` (código sin mensaje, como el resto) y no guarda nada; la fecha la pone el servidor.
  - Registrarse dos veces responde `CONFLICT`. `register` sin haber corrido `ensureUser` responde `NOT_FOUND`. El email del cliente sale de la identidad; `update` puede corregir `nombre`, `telefono` y `email` (al menos uno; no hay forma de vaciar el teléfono) y nunca toca el consentimiento.
  - Eliminación (R7): `customers:requestDeletion` deja la fila, pone `nombre` en "Cliente anonimizado", borra `telefono`, `email` y `userId`, y fija `anonimizadoEn`. Conserva el consentimiento (versión y fecha; no son datos personales), así que pagos y auditoría que referencian al cliente quedan intactos. `payments` y `auditLog` aún no existen: el test usa tablas de prueba (`testPayments`, `testAudit`) en un módulo multi-punto.
  - Después de anonimizar, el perfil viejo es inalcanzable: `me` devuelve `null` y `update` responde `NOT_FOUND`. Si la persona vuelve a entrar y se registra, se crea un perfil nuevo (con nuevo consentimiento); la fila anonimizada no se reutiliza. Mientras no exista `auditoria`, la solicitud de eliminación no queda registrada.
  - Reemplazado por la decisión del dueño (ver "Baja completa" más abajo): la fila de `users` ya no queda tras la baja de un cliente que no es personal.
- Baja completa del cliente (decisión del dueño, L6 de `odd/tasks/roles-y-acceso.md`: "se borra todo lo del cliente que da la baja"):
  - Se borra lo personal y la cuenta de ingreso; **pagos y auditoría se conservan** (contabilidad), referenciando al cliente anonimizado. `customers:requestDeletion` es de **nivel identidad** (identidad autenticada; no exige fila de `users`, así que nunca responde `NOT_FOUND`; registrada en la lista exacta de nivel identidad: sin fila de `users` no puede pasar por `userMutation` y un `NOT_FOUND` no debe leerse como "no es personal"). Devuelve `{ esPersonal }`, verdadero si se cumple **cualquiera**: la fila de `users` del token tiene membresía por `userId` (cualquier estado); existe una membresía por `email` igual al email normalizado de la identidad (cualquier estado, incluida una `invitada` que nunca se activó); o alguna fila de `users` con ese email (`users.by_email`) tiene membresía.
  - Si `esPersonal`: solo se anonimiza el perfil de cliente (si existe); la fila de `users`, la membresía y la cuenta de Clerk se conservan. Si no: se anonimiza el perfil (si existe) y se borra la fila de `users` del llamador (si existe).
  - Reintentos: idempotente. Tras una baja de quien no es personal ya no hay nada que hacer y responde `{ esPersonal: false }` otra vez, sin error.
  - La cuenta de Clerk la borra una Server Action de Next (`app/(comensal)/cuenta/acciones.ts`): verifica `auth()`, llama a Convex con el token de la sesión (plantilla `convex`), y **solo si Convex respondió explícitamente `esPersonal === false`** ejecuta `clerkClient().users.deleteUser(userId)` (el `userId` sale solo de `auth()`; no recibe ids del navegador). Cualquier error de Convex, incluido `NOT_FOUND`, no toca Clerk y devuelve fallo para reintentar. Un 404 de Clerk al borrar significa "ya borrada" y es éxito. Necesita `CLERK_SECRET_KEY` en el entorno del servidor de Next. Si Clerk falla después de que Convex terminó, la persona puede reintentar.
  - Clerk en español (`@clerk/localizations` `esES`) y aterrizaje por rol tras ingresar (`/continuar`: corre `ensureUser` y redirige: permisos de gestión → `/panel`, `tables.open` → `/mozo`, `orders.prepare` → `/cocina`, si no → `/`).
- Correcciones de verificación (T4): `roles:update` también aplica la regla 3 a cada titular del rol (cualquier estado: una `invitada` se puede activar y una `desactivada` reactivar) con sus permisos efectivos; `ensureUser` solo actualiza `users.email` si Clerk marca el email como verificado (el nombre sí se actualiza siempre).
