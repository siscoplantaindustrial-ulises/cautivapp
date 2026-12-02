# ADR-006: Decisiones técnicas de tenancy

Estado: reemplazada por ADR-008 (17/11/2026)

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
