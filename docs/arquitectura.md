# Arquitectura

## Stack

| Componente | Tecnología | Responsabilidad |
| --- | --- | --- |
| App | Next.js (App Router), PWA | Interfaces, navegación, páginas públicas y paneles |
| Lenguaje | TypeScript estricto | Tipos de punta a punta |
| Estilos | Tailwind CSS | Tokens de `docs/diseno.md` como tema |
| Backend y datos | Convex | Datos, reglas de negocio, validaciones, tiempo real, tareas programadas, archivos, webhooks (HTTP actions) |
| Identidad | Clerk | Inicio de sesión, recuperación de acceso. Los permisos los resuelve la app, no Clerk. |
| Pagos | Mercado Pago Checkout Pro | Crear cobros, procesar pagos, notificar por webhook, devoluciones |
| Email | Resend | Recibos, confirmaciones, recordatorios |
| Hosting | Vercel (plan pago: el uso es comercial) | Despliegue de Next.js |

Decisión y alternativas en `docs/decisiones/ADR-002-stack.md`. Antes de los módulos de pago se hace una prueba técnica de Checkout Pro + webhook en Convex.

## Estructura por módulos

```text
convex/
  _lib/          tenancy, permisos, auditoría, dinero, idempotencia
  catalogo/      schema, queries, mutations, dominio, tests
  pedidos/
  mesas/
  pagos/
  caja/
  ...
app/
  (comensal)/    carta, mesa, pedir, cuenta
  mozo/
  cocina/
  panel/
bars/<bar>/      marca del establecimiento
```

Cada módulo separa esquema y validaciones, queries, mutations, lógica de dominio (funciones puras), tipos y tests. Los componentes visuales no calculan importes, permisos ni estados.

## Tenancy

Detalle en `docs/decisiones/ADR-001-multi-tenancy.md`.

- Toda tabla de negocio tiene `tenantId` e índices que lo encabezan.
- El tenant se resuelve en el servidor desde la identidad: membresía del usuario, o acceso de mesa del invitado. Nunca desde un parámetro del cliente.
- Todas las funciones pasan por wrappers que resuelven tenant y permiso antes del handler: `tenantQuery`, `tenantMutation`, `tenantAction` y sus versiones `internal*`; `internalRecord*` para procesadores de registros; `publicTenantQuery` para la carta pública por slug o host. El tenant activo lo fija `selectTenant`. Un lint y un test fallan si una función exportada no usa wrapper (ADR-006).
- Al relacionar registros se valida que sean del mismo tenant.
- Tareas programadas y webhooks resuelven el tenant desde el registro que procesan.
- Despliegue: una instancia por establecimiento, con sus cuentas a nombre del dueño. El código ya soporta varios tenants en una instancia si más adelante conviene.

## Permisos

Granulares. Un rol es un conjunto de permisos configurable por tenant.

- El código pregunta por un permiso concreto, nunca por el nombre de un rol. Los wrappers (`tenantQuery`, `tenantMutation`, `tenantAction` y sus `internal*`) exigen declarar `permission`: un permiso del catálogo o `"member"` (cualquier miembro activo; lista fijada por un test). Los procesadores de registros y `publicTenantQuery` declaran `"none"` porque no tienen miembro.
- Helpers `can(ctx, permiso)` y `requirePermission(ctx, permiso)` (rechaza con `FORBIDDEN`, "No tenés permiso para esto", y registra el intento). Permisos efectivos = permisos del rol ∪ permisos extra de la membresía, resueltos en cada llamada: una membresía desactivada pierde el acceso en la siguiente.
- Gestión del personal y de los roles: permiso `users.manage`. Nadie otorga un permiso que no tiene, nadie modifica su propia membresía y siempre queda un dueño activo (ADR-007).

| Permiso | Mozo | Encargado | Cocina | Dueño |
| --- | --- | --- | --- | --- |
| `products.read` | sí | sí | sí | sí |
| `products.write` | | | | sí |
| `products.availability` | | sí | sí | sí |
| `orders.read` | sí | sí | sí (sin montos) | sí |
| `orders.create` | sí | sí | | sí |
| `orders.cancel` | | sí | | sí |
| `orders.prepare` | | sí | sí | sí |
| `tables.open` / `tables.close` | sí | sí | | sí |
| `calls.attend` | sí | sí | | sí |
| `payments.register` | sí | sí | | sí |
| `payments.refund` | | sí | | sí |
| `discounts.apply` | sí | sí | | sí |
| `coupons.redeem` | sí | sí | | sí |
| `cash.open` / `cash.close` | | sí | | sí |
| `reservations.manage` | | sí | | sí |
| `promos.manage` / `points.manage` | | | | sí |
| `reports.read` | | | | sí |
| `audit.read` | | | | sí |
| `users.manage` / `settings.manage` | | | | sí |

## Dinero

- Centavos enteros (`number` entero validado). Moneda del tenant (ARS).
- Repartos (partes iguales, descuentos proporcionales, ítems compartidos) con un único helper `allocate(total, pesos)` que asigna los centavos sobrantes de forma determinista: por mayor resto, y en empate por orden de ítem o participante. La suma siempre es exacta.
- Venta, cobro, devolución, propina y movimiento de caja son entidades distintas.

## Pagos

Detalle en `docs/decisiones/ADR-004-pagos.md` y en la spec `pagos-mercadopago`.

- El backend crea la preferencia con el monto calculado en el servidor y una `external_reference` propia.
- Confirmación solo por webhook: validar firma, consultar el pago en la API, verificar monto, moneda, referencia y tenant.
- Idempotencia por clave en toda operación sensible: crear pago, confirmar pago, aplicar descuento, acreditar puntos, devolver, descontar stock.
- Una reserva de saldo en curso no se libera por tiempo sin antes consultar el estado real del pago. Un pago aprobado tarde se concilia, nunca se pierde.

## Seguridad

Validación de entradas con los validadores de Convex, autorización por acción, rate limiting en endpoints públicos (unirse a mesa, take away, login), webhooks firmados, errores sin detalles internos, sin datos sensibles en logs. Amenazas a probar: ver `docs/testing.md`.

## Privacidad

Ley 25.326. Datos mínimos por operación (take away: nombre y teléfono; cuenta: email). Política de privacidad, consentimiento con versión y fecha, y procedimientos de acceso, rectificación y eliminación o anonimización (los pagos se conservan anonimizados). Validar requisitos con asesoramiento antes del lanzamiento.

## Contingencias

| Falla | Qué pasa |
| --- | --- |
| Internet del bar | Indicador visible de "sin conexión" en mozo, cocina y panel. Procedimiento en papel. Al volver: conciliación manual asistida que detecta pedidos y pagos ya cargados. |
| Mercado Pago | Se ofrece pago en efectivo o transferencia registrada por el personal. Los pagos en curso se reconsultan al volver. |
| Resend o push | El pago y el pedido siguen; los avisos se reintentan. |
| Convex o Vercel | El salón pasa a papel. Se monitorea y se alerta. |

## Entornos y despliegue

Desarrollo, staging y producción, cada uno con su Convex y sus credenciales (Mercado Pago de prueba fuera de producción). Sin datos reales en desarrollo ni staging. Migraciones probadas en staging. Despliegues reversibles sin perder movimientos financieros. Backups y monitoreo de errores con alerta de fallos financieros. Variables, ramas y CI: `docs/entornos.md`.

## Preparación para otros bares

Sin sistema de suscripciones todavía. Sí: tenant en todo, configuración y marca por establecimiento, módulos habilitables por tenant, credenciales de integraciones por tenant y registro de uso.
