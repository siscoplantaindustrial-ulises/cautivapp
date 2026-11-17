# Modelo de datos

Todas las tablas de negocio llevan `tenantId` y fechas de creación y modificación. Los importes son centavos enteros. Las tablas marcadas como **libro** son de solo inserción.

## Establecimiento y personas

| Tabla | Campos clave | Notas |
| --- | --- | --- |
| `tenants` | nombre, slug, zona horaria, moneda, estado (`activo`/`suspendido`), dominios, módulos habilitados, configuración | La configuración incluye horarios, reglas de puntos, reservas, viandas, límites de descuento. |
| `tenantSecrets` | tenantId, proveedor, credenciales cifradas | Solo legible desde actions internas. |
| `users` | tokenIdentifier, email (minúsculas), nombre, activeTenantId opcional | Identidad global. `ensureUser` la crea y actualiza al iniciar sesión con los datos de Clerk (ADR-007, E1). `activeTenantId` lo fija `selectTenant` o, si el usuario tiene una sola membresía activa, `ensureUser`. Índices `by_token` y `by_email`. |
| `memberships` | tenantId, userId opcional, email opcional, roleId, permisosExtra, estado (`invitada`/`activa`/`desactivada`) | Personal del establecimiento. Una invitación es una membresía `invitada` con `email` normalizado y sin `userId`; `ensureUser` la pasa a `activa` y le asigna el usuario cuando entra con ese email verificado (ADR-007, E2). Un usuario tiene una sola membresía por tenant. Permisos efectivos = permisos del rol ∪ `permisosExtra`. Índices `by_tenant_user`, `by_tenant_email`, `by_tenant_role`; `by_user` y `by_email` no empiezan por `tenantId`: excepciones de R2 (ADR-006, ADR-007). |
| `roles` | tenantId, clave, nombre, permisos, sistema | Conjuntos de permisos configurables por tenant. Por defecto: `mozo`, `encargado`, `cocina` y `dueno` (de sistema, todos los permisos, no editable). Índice `by_tenant_clave`. |
| `customers` | tenantId, userId opcional, nombre, teléfono, email, consentimiento (versión, fecha) | Cliente registrado o datos mínimos de take away. |
| `auditLog` **libro** | tenantId, userId, acción, entidad, entidadId, antes, después, motivo, autorizadoPor | Sin edición ni borrado. |

## Catálogo

| Tabla | Campos clave |
| --- | --- |
| `categories` | nombre, orden, activa |
| `products` | categoryId, nombre, descripción, precio, etiquetas, sectores de producción, fotoId opcional, modelo3dId opcional, controlaStock, activo, agotadoHasta |
| `modifierGroups` | productId, nombre, obligatorio, mínimo, máximo |
| `modifierOptions` | groupId, nombre, precioAdicional, activa |
| `productionSectors` | nombre (cocina, barra, otros) |

## Salón

| Tabla | Campos clave |
| --- | --- |
| `diningTables` | nombre visible, sector del salón opcional, qrToken aleatorio, activa |
| `tableSessions` | tableId, estado (`abierta`, `cerrada`), codeHash, codeVersion, intentosFallidos, bloqueadaHasta, comensales, abiertaPor, reservaId opcional, anfitrionBeneficio |
| `tableAccesses` | sessionId, tokenHash, dispositivo, revocado, expira |
| `waiterCalls` | sessionId, motivo, estado (`activo`, `en_camino`, `atendido`, `cancelado`), atendidoPor |

## Pedidos

| Tabla | Campos clave |
| --- | --- |
| `orders` | canal (`mesa`, `takeaway`, `vianda`), estado, sessionId opcional, customerId opcional, retiroEn, formaDePagoElegida, totales calculados, creadoPor |
| `orderItems` | orderId, productId, snapshot (nombre, descripción, variantes, precio unitario), cantidad, sector, estadoPreparacion, anulado, motivoAnulacion |
| `discounts` | alcance (pedido, ítem, sesión), tipo (porcentaje, monto), valor, origen (promo, manual, anfitrión, cupón), motivo, aplicadoPor, autorizadoPor, idempotencyKey |
| `itemShares` | orderItemId, participante, fracción | Reparto de ítems compartidos al pagar por ítems. |

## Viandas

| Tabla | Campos clave |
| --- | --- |
| `mealMenus` | fecha, productId, guarniciones permitidas, precio, cupo, cierre |
| `mealOrders` | se modela como `orders` con canal `vianda` + referencia a `mealMenus` y guarnición elegida |

## Cobros

| Tabla | Campos clave |
| --- | --- |
| `payments` | sessionId u orderId, monto, propina, medio (`mercadopago`, `efectivo`, `transferencia`), estado, mpPreferenceId, mpPaymentId, externalReference, idempotencyKey, registradoPor, asignación (ítems, partes, monto) |
| `balanceHolds` | sessionId, paymentId, monto, estado (`activa`, `liberada`, `consumida`), verificadaEn | Reserva de saldo durante un pago en curso. |
| `refunds` | paymentId, monto, motivo, estado, mpRefundId, registradoPor |
| `webhookEvents` **libro** | proveedor, idEvento, payload, procesado, error | Para idempotencia y conciliación. |
| `receipts` | paymentId, número, archivoId |

## Caja

| Tabla | Campos clave |
| --- | --- |
| `cashShifts` | abiertaPor, fondoInicial, abiertaEn, cerradaPor, cerradaEn, efectivoContado, diferencia, explicación, estado |
| `cashMovements` **libro** | shiftId, tipo (venta, cobro, propina, ingreso, egreso, devolución, ajuste), medio, monto, referencia, registradoPor |

## Fidelización y gestión

| Tabla | Campos clave |
| --- | --- |
| `promotions` | nombre, tipo, valor, alcance, vigencia, días, horario, acumulable, límites, activa |
| `pointsLedger` **libro** | customerId, tipo (acreditación, canje, reversión, ajuste, vencimiento), puntos, paymentId o redemptionId, idempotencyKey |
| `rewards` | nombre, descripción, costoPuntos, productId opcional, disponible |
| `redemptions` | customerId, rewardId, códigoCupón, vence, usadoEn, validadoPor |
| `reservations` | customerId o contacto, fecha, franja, personas, estado, observaciones |
| `reservationSlots` | día, franja, cupo |
| `stockItems` | productId, unidad, mínimo |
| `stockMovements` **libro** | stockItemId, tipo (entrada, salida, venta, ajuste, merma, devolución), cantidad, referencia, idempotencyKey |

## Relaciones clave

- Una sesión de mesa tiene muchos pedidos, accesos, llamados, pagos y reservas de saldo.
- Un pago puede cubrir ítems de varios pedidos de la misma sesión.
- Un descuento se aplica a un pedido, un ítem o una sesión; su reparto por ítem se calcula, no se guarda a mano.
- Saldos de caja, puntos y stock se calculan desde su libro.
