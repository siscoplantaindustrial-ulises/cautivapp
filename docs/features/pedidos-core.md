# pedidos-core

Etapa: 2 · Riesgo: alto

## 1. Objetivo
Un solo modelo de pedido para mesa, take away y vianda, con importes calculados en el servidor.

## 2. Alcance
- Pedido con canal, estado, sesión o cliente, y totales.
- Ítems con snapshot de producto y variantes, cantidad, notas, sector de producción y estado de preparación.
- Funciones de dominio: cálculo de totales, aplicación de descuentos, reparto con `allocate`.
- Anulación de ítems y pedidos con motivo.

## 3. Fuera de alcance
Cobro (pagos-mercadopago, pago-en-mesa). Interfaces de cada canal.

## 4. Requisitos funcionales
- RF1. Crear pedido con ítems y variantes.
- RF2. Agregar ítems a un pedido abierto (mesa).
- RF3. Anular ítems o el pedido completo.
- RF4. Consultar totales: consumo, descuentos, total, cobrado, saldo.

## 5. Reglas de negocio
- R1. El cliente manda productos, variantes, cantidades y notas; nunca precios ni totales.
- R2. Cada ítem guarda nombre, descripción, variantes y precio del momento.
- R3. Total = suma de ítems no anulados − descuentos, nunca negativo.
- R4. Un descuento sobre el pedido se reparte entre ítems con `allocate`; la suma es exacta.
- R5. No se borran pedidos confirmados ni ítems con impacto financiero; se anulan con motivo y auditoría.
- R6. Anular un ítem ya cobrado exige registrar una devolución.
- R7. No se pueden pedir productos inactivos o agotados.

## 6. Validaciones
Cantidad entera 1–99; variantes según mínimo y máximo del grupo; notas hasta 140 caracteres (contados como los ve la persona: un emoji es 1); hasta 50 líneas por pedido (`LINEAS_MAX`, `INVALID_INPUT` con mensaje claro; vale también para comandas y viandas que usan `armarItems`).

## 7. Permisos
`orders.create`, `orders.cancel`. Cocina: `orders.prepare` sin montos.

## 8. Estados y transiciones
Pedido: `pendiente` → `aceptado` → `en_preparacion` → `listo` → `entregado`; desde `pendiente`, `aceptado` o `en_preparacion` → `cancelado`. Cada canal puede saltar estados (vianda: `aceptado` → `listo`). Ítem: `pendiente` → `en_preparacion` → `listo` → `entregado`, o `anulado`. Toda transición valida estado previo y permiso.

## 9. Manejo de errores
Producto agotado entre que se arma y se confirma: el pedido falla indicando qué ítem.

## 10. Criterios de aceptación
Reglas y transiciones con test; pruebas financieras de `docs/testing.md` sobre totales en verde.

## 11. Escenarios de prueba
- Cliente manda un precio en el payload → ignorado o rechazado.
- Cambio de precio después del pedido no altera su total.
- Descuento del 15 % sobre 4 ítems: reparto exacto.
- Transición inválida (`entregado` → `en_preparacion`) → rechazada.
- Anular ítem cobrado sin devolución → rechazado.

## 12. Dependencias
carta-admin, auditoria.

## 13. Riesgos conocidos
Errores de redondeo: concentrados en `allocate`.

## 14. Decisiones pendientes
Política de cancelación con cargo (por defecto: sin cargo).

## 15. Implementación (backend)
- **Funciones públicas (S6, S7, S17, S18)**: `convex/orders.ts`, solo para el personal (los canales públicos de take-away y viandas reutilizarán `_lib/pedidos.ts`).

  | Función | Permiso | Qué hace |
  | --- | --- | --- |
  | `orders:crear` {canal, items} | `orders.create` | Crea el pedido en `pendiente` con sus ítems, todo o nada. |
  | `orders:agregarItems` {orderId, items} | `orders.create` | Solo canal `mesa` en `pendiente`, `aceptado` o `en_preparacion`; si no, `CONFLICT`. |
  | `orders:atenderPedido` {orderId, estado} | `orders.create` | Pasa a `aceptado` o `entregado`. |
  | `orders:prepararPedido` {orderId, estado} | `orders.prepare` | Pasa a `en_preparacion` o `listo`. |
  | `orders:prepararItem` {itemId, estado} | `orders.prepare` | Ítem a `en_preparacion` o `listo`. |
  | `orders:entregarItem` {itemId} | `orders.create` | Ítem a `entregado`. |
  | `orders:anularItem` {itemId, motivo} | `orders.cancel` | Anula un ítem. |
  | `orders:cancelar` {orderId, motivo} | `orders.cancel` | Cancela el pedido. |
  | `orders:obtener` {orderId} | `orders.read` | Pedido con ítems; con montos y `totales` solo si corresponde. |

  Las transiciones se dividen por permiso (en vez de un permiso genérico) para que cada wrapper declare el suyo.
- **Entrada estricta (R1, S9, S21)**: `itemInput` (`_lib/pedidos.ts`) acepta solo `productId`, `opciones` (ids), `cantidad` y `notas`. El validador es estricto: un precio o total en el payload se rechaza antes de ejecutar el handler.
- **Snapshot (R2, S10, S21)**: cada ítem guarda `nombre`, `descripcion`, `variantes` (`grupoId`, `grupo`, `opcionId`, `opcion`, `precioAdicional`), `precioUnitario` (base + adicionales, con `calcularPrecio` de carta-publica), `cantidad`, `notas`, `sectores` y `estadoPreparacion`. `productId` solo sirve para "tiene ventas". Cambiar la carta después no altera el pedido.
- **Validaciones (S15, S16, S19)**: cantidad entera 1–99, notas recortadas hasta 140, variantes según `calcularPrecio` (`INVALID_INPUT` si faltan elecciones). Producto o categoría inactivos, o producto agotado: `CONFLICT` con el nombre (`"Flan" está agotado.`). Se valida todo antes de escribir: un ítem inválido falla el pedido entero.
- **Importes (R3, R4, S4, S11, S12, S22)**: `_lib/allocate.ts` `allocate(total, pesos)` es el único lugar donde se reparte un importe: mayor resto con `BigInt`, empates por posición; rechaza entradas vacías, negativas o no enteras, y pesos todos en cero con total positivo. `_lib/totales.ts` tiene `montoDescuento`, `repartirDescuento` (reparte con `allocate`, tope en el consumo) y `calcularTotales`. Cada descuento porcentual se aplica sobre el consumo (no se componen), redondeado al centavo, y su suma nunca supera el consumo (total ≥ 0). Casos fijos de `docs/testing.md` (100,00 / 3, 10.000,00 / 3, 15 %) en `convex/_lib/totales.test.ts`.
- **Totales al leer (S2, S8)**: no se guardan importes en `orders`; `orders:obtener` calcula `{ consumo, descuentos, total, cobrado, devuelto, saldo }` desde los ítems no anulados. `descuentos` es la parte que corresponde a ese pedido de los descuentos `aplicado` de su sesión (descuentos-puntuales, ver §15 de su documento); `cobrado` viene de `_lib/cobros.ts`.
- **Cocina sin montos (S17)**: `obtener` devuelve precios, subtotales, adicionales y `totales` solo con `orders.create` o `orders.cancel`. Con solo `orders.read`/`orders.prepare` el mismo pedido sale sin ningún importe.
- **Transiciones (S18, S21)**: pedido, un paso adelante: `pendiente` → `aceptado` → `en_preparacion` → `listo` → `entregado`. Salto por canal (`_lib/pedidos.ts`): solo vianda `aceptado` → `listo`. `cancelado` se alcanza únicamente con `orders:cancelar`. Ítem: `pendiente` → `en_preparacion` → `listo` → `entregado`; un ítem anulado o de un pedido cancelado no se mueve. Una transición inválida responde `INVALID_TRANSITION` (p. ej. `entregado` → `en_preparacion`).
- **Anulación y cancelación (S5, S13, S14, S21, S23)**: nada se borra. El `motivo` se recorta, es obligatorio (`INVALID_INPUT` "Indicá el motivo.") y admite hasta 500 caracteres. `anularItem` vale en cualquier `estadoPreparacion` (incluso `entregado`); un ítem ya anulado o de un pedido cancelado da `INVALID_TRANSITION`. Si `itemCobrado` es verdadero: `CONFLICT` "Registrá la devolución antes de anular un ítem cobrado." (R6). `cancelar` solo desde `pendiente`, `aceptado` o `en_preparacion`; aplica R6 a todos los ítems vivos, anula cada uno con el mismo motivo (conserva el motivo de los ya anulados), guarda `motivoCancelacion` y deja el estado en `cancelado`. Auditoría (`motivoObligatorio`): `orderItems.void` (entidad `orderItems`; `antes`/`despues` con `anulado`, `nombre`, `cantidad`, `precioUnitario`, `estadoPreparacion`) y `orders.cancel` (entidad `orders`; `antes` `{ estado }`, `despues` `{ estado: "cancelado" }`, una sola fila por cancelación).
- **§14 resuelta por defecto (S23)**: sin cargo. Cancelar anula todos los ítems, así el total queda en 0. Si el dueño decide cobrar un cargo por cancelar, hay que cambiar esta regla.
- **Ventas (S24)**: `productoTieneVentas` (`_lib/ventas.ts`) responde desde `orderItems` (índice `by_product`).
- **Tablas (S2, S3)**: `orders` (`canal`, `estado`, `creadoPor`, `motivoCancelacion`) y `orderItems`, sin `tenantId`. Nunca se borran filas.
- **Puntos de conexión para otras features**:
  - `_lib/cobros.ts`: `cobrosDelPedido` (devuelve `{ cobrado: 0, devuelto: 0 }`) e `itemCobrado` (`false`). pagos-mercadopago y pago-en-mesa reemplazan estos cuerpos; es el único lugar donde pedidos-core pregunta por pagos. En tests se simulan con `setCobrosOverrideForTest`.
  - Descuentos: `calcularTotales` y `repartirDescuento` reciben los descuentos como parámetro. descuentos-puntuales agregó la tabla `discounts` y `_lib/descuentos.ts`; `obtener` y la cuenta de la sesión (`_lib/cuenta.ts`) pasan el descuento ya repartido.
  - Campos opcionales a agregar: `sessionId` (mesas-y-sesiones); `customerId`, `retiroEn` y `formaDePagoElegida` (take-away). Mientras no exista `sessionId`, un pedido de `mesa` admite ítems mientras no esté `listo`, `entregado` ni `cancelado`.
- **Después, en cocina-y-barra (R3, L3, L4)**: el pedido también avanza solo según el estado de sus ítems (`_lib/pedidos.ts` `estadoPorItems`, tras `prepararItem`, `entregarItem` y `anularItem`), además de las transiciones manuales de arriba; y un ítem cuyo producto no tiene sectores se rutea al sector `barra`. Ver `docs/features/cocina-y-barra.md` §15.
