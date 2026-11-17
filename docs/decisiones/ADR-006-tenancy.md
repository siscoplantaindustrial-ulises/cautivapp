# ADR-006: Decisiones técnicas de tenancy

Estado: aceptada, 16/11/2026

## Contexto
La spec `tenancy` implementa ADR-001: tenant resuelto en el servidor, wrappers obligatorios, tablas con `tenantId` y un control que impida funciones de negocio sin wrapper. La propuesta (riesgo alto) fue aprobada por el desarrollador.

## Problema
Resolver páginas públicas, tenant activo, tenant suspendido, usuarios y membresías mínimas, y procesadores de registros (jobs y webhooks), sin dependencias nuevas y con controles automáticos que fallen si alguien se salta los wrappers.

## Alternativas
1. `convex-helpers` (custom functions) y tenant pasado como argumento validado.
2. Wrappers propios en `convex/_lib/`, tenant siempre desde la identidad o desde el registro procesado, y controles de lint y test.

## Decisión
Alternativa 2.

- **D1. Páginas públicas**: Next resuelve host → slug (`tenants.dominios`) y `publicTenantQuery` recibe `slug` (o `host`). Solo expone datos públicos. Es la única excepción a R1.
- **D2. Tenant suspendido**: lectura solo con el permiso `settings.manage`. *(16/11/2026: decía `membership.rol === "dueño"`; `roles-y-acceso` lo pasó a permiso porque el código pide permisos, no nombres de rol; ver ADR-007, E6.)* Mutations, actions y consultas públicas se rechazan (`TENANT_SUSPENDED` / `NOT_FOUND`).
- **D3. Tenant activo**: se guarda en `users.activeTenantId` y lo fija la mutation `selectTenant(slug)`, que valida la membresía en el servidor.
- **D4. Usuarios y membresías**: tenancy crea `users` y `memberships` mínimos; `roles-y-acceso` los amplía. El acceso de mesa del invitado es un punto de extensión (`resolveGuestAccess`) que rechaza hasta `mesas-y-sesiones`.
- **D5. Wrappers propios**, sin `convex-helpers`. El acceso cruzado responde `ConvexError({ code: "NOT_FOUND" })`, igual que un registro inexistente.
- **Procesadores de registros** (R4): `internalRecordQuery`, `internalRecordMutation` e `internalRecordAction` reciben solo el id del registro y toman el tenant del propio registro. Con el tenant suspendido no hay membresía, así que no aplica la excepción del dueño: mutations y actions se rechazan y las queries internas leen (son del servidor, no públicas y no cambian nada).
- **Tablas de prueba**: los productos, pedidos y pagos de los tests viven en `convex/_test/tenancy.schema.ts`. Los archivos con más de un punto no se despliegan (`node_modules/convex/src/bundler/index.ts:469-473`) y el esquema real no los importa.
- **Lint** (`eslint.config.mjs`, `no-restricted-imports`): en `convex/` solo `convex/_lib/**`, `convex/health.ts` y `convex/_test/**` pueden importar `query`, `mutation`, `action`, `internal*` y `httpAction` de `_generated/server`. Las funciones de identidad (`tenants/admin.ts`, `tenants/session.ts`) lo hacen con un `eslint-disable-next-line` justificado en la línea.
- **Test de cobertura de wrappers** (`convex/tenants/wrapper-coverage.test.ts`): importa todo módulo desplegable (mismas reglas del bundler) y exige que toda función registrada esté envuelta (`isTenancyWrapped`), marcada de identidad (`isIdentityLevel`: `selectTenant`, `resolveForAction`, `resolveRecordForAction`, `tenants/admin:*`) o en la lista `health:ping`. El error nombra `módulo:export`.
- **Test R2** (`convex/tenants/schema-r2.test.ts`): toda tabla salvo las globales `tenants` y `users` tiene `tenantId` y sus índices empiezan por él. Excepción: `memberships.by_user`, búsqueda de las membresías de un usuario entre tenants (elegir tenant); es de identidad y las filas igual llevan `tenantId`. Agregar excepciones exige editar `INDEX_EXCEPTIONS` con su motivo.

## Justificación
Cero dependencias nuevas. Los wrappers marcan sus funciones, y esa marca permite que un test, no la revisión humana, detecte una función de negocio sin wrapper. Tomar el tenant del registro evita confiar en el payload de un webhook.

## Consecuencias
- Una feature nueva que exporte una función sin wrapper rompe lint y tests; si es legítima, se marca `markIdentityLevel` o se agrega a la lista con justificación.
- Las funciones HTTP (`httpAction`) no tienen wrapper todavía; el test las detecta (`isHttp`) y fallarán hasta que `pagos-mercadopago` defina el suyo.
- Punto abierto para `pagos-mercadopago`: si un webhook financiero de un tenant suspendido debe aplicarse. Rechazarlo no pierde el pago: el evento queda en `webhookEvents` para conciliar.
- Resuelto en ADR-007 (E1): `ensureUser` crea las filas de `users` al iniciar sesión, sin webhook.
- Los chequeos replican las reglas del bundler de Convex: todas las extensiones (`.ts .tsx .mts .cts .js .jsx .mjs .cjs`) y los archivos de un solo punto en `convex/_test/` (se despliegan, así que se lintean y entran en el test de cobertura); solo se excluyen los de varios puntos.
- El conjunto de funciones identity-level está fijado por un test (lista exacta); agregar una requiere cambiar ese test y justificarlo.
- Los registradores genéricos (`queryGeneric`, `mutationGeneric`, `actionGeneric`, `internal*Generic`, `httpActionGeneric` de `convex/server`) quedan restringidos por lint fuera de `convex/_lib/`.
- `publicTenantQuery` reserva los argumentos `slug` y `host`. Un duplicado en `users`/`memberships`/`tenants` responde `INTERNAL` genérico, sin ids.
- Los usuarios de tests y el fixture de dos tenants están en `convex/_test/`; no forman parte del despliegue.
- Implementación de `tenancy` (T1), divergencias y detalles respecto de lo anterior:
  - `UNAUTHENTICATED`: sin identidad, los wrappers y `selectTenant` responden `ConvexError({ code: "UNAUTHENTICATED" })`. Ningún documento lo definía. Un usuario sin fila en `users`, sin `activeTenantId`, sin membresía válida o con membresía `desactivada` responde `NOT_FOUND`. `FORBIDDEN` lleva además el mensaje fijo "No tenés permiso para esto"; el resto solo `{ code }`. Otros códigos: `CONFLICT` (alta de tenant con slug o dominio repetido), `INVALID_ARGUMENT` (slug inválido) e `INTERNAL`.
  - Roles mínimos (decisión de producto): `tenancy` crea la tabla `roles` y `createTenant` siembra el rol de sistema `dueno` con solo `settings.manage`; `can` y `requirePermission` calculan `role.permisos ∪ membership.permisosExtra`. El catálogo completo, la UI y `ensureUser` siguen en `roles-y-acceso`. No se registra el intento rechazado de `requirePermission` todavía.
  - Una membresía con `userId` y estado `invitada` o `activa` es válida; `desactivada` responde `NOT_FOUND`.
  - Tenant suspendido: una lectura de un miembro sin `settings.manage` responde `TENANT_SUSPENDED` (no `NOT_FOUND`); mutations y actions responden `TENANT_SUSPENDED` incluso al dueño.
  - Las páginas públicas pasan el slug configurado del bar (una instancia por bar, ADR-001); `host` queda soportado en `publicTenantQuery`. `tenants.dominios` es un array y no se indexa: el host se resuelve recorriendo `tenants` (pocos por instancia). Pasar ambos selectores o ninguno responde `NOT_FOUND`.
  - `selectTenant(slug)` recibe un slug del cliente, pero lo valida contra una membresía válida; es de identidad y no cambia el tenant de ninguna otra función.
  - Excepciones de R2: además de `memberships.by_user`, `memberships.by_email` (invitaciones por email verificado, ADR-007 E2). Ambas están en `INDEX_EXCEPTIONS`.
  - Los wrappers rechazan al definirse los argumentos `tenantId`, `recordId`, `slug` y `host` (R1); `publicTenantQuery` los agrega él mismo. Los procesadores de registros (`internalRecord*`) reciben solo `recordId`; `table` se declara en el código.
  - Las actions resuelven con `internal._lib.resolve.resolveForAction` / `resolveRecordForAction` (identity-level, en `convex/_lib/resolve.ts`); `resolveForAction` recibe el `tokenIdentifier` de la identidad verificada de la action. Lista exacta de identity-level: esas dos, `tenants/session:selectTenant` y `tenants/admin:createTenant`. La lista de funciones con permiso `"member"` también está fijada por test (`tenants/session:currentTenant`).
  - Alta de tenant: `npx convex run tenants/admin:createTenant '{"nombre":"…","slug":"…","zonaHoraria":"…","moneda":"…"}'`.
  - `resolveGuestAccess` responde `NOT_FOUND` hasta `mesas-y-sesiones`.
  - El test de cobertura recorre `/convex/**` con `import.meta.glob`, desde la raíz del repo, con las reglas del bundler.
  - R1 también se aplica por tipo: los wrappers rechazan al definirse cualquier validador de args que contenga `v.id("tenants")` (con cualquier nombre, anidado en objetos, arrays, uniones, records u opcionales). `publicTenantQuery` solo conserva su `slug`/`host`.
  - `selectTenant` funciona sobre un tenant suspendido, por diseño: solo modifica `users.activeTenantId` (no escribe datos del tenant), y el acceso posterior sigue sujeto a las reglas de suspensión (S13).
  - Riesgo residual: un `ctx.db.get/query` crudo dentro de un handler depende de que se use `getInTenant`/`requireSameTenant`; ningún wrapper lo impide.
  - Riesgo residual: un `import()` dinámico de un registrador genérico no lo bloquea el lint; el test de cobertura lo respalda para las funciones exportadas.
  - Riesgo residual: `markWrapped` es importable y podría marcar un registrador sin wrapper; solo se detecta en revisión.
