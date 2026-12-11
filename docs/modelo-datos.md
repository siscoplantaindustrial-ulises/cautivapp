# Modelo de datos

Todas las tablas llevan fechas de creación y modificación. Cada repo tiene un solo bar, así que ninguna tabla lleva identificador de establecimiento (ADR-008). Los importes son centavos enteros. Las tablas marcadas como **libro** son de solo inserción.

## Establecimiento y personas

| Tabla | Campos clave | Notas |
| --- | --- | --- |
| `configuracion` | nombre, zona horaria, moneda, módulos habilitados, configuración, demoraMinutos opcional | Una sola fila: la configuración del único bar de este repo. Reemplaza a la tabla de establecimientos que existía antes de ADR-008. La configuración incluye horarios, reglas de puntos, reservas, viandas, límites de descuento. `limitesDescuento` opcional (descuentos-puntuales S10): `activo` (interruptor global, apagado si falta) y, por rol (`clave`), `porcentajeMax` (1–100) y/o `montoMax` (centavos, entero > 0); lo lee `getLimitesDescuento`. `reservas` opcional (reservas S2, ADR-012): una sola ventana nocturna igual todos los días, `desde` y `hasta` ("HH:MM", `desde` < `hasta`, ambos inclusive; por defecto 20:00 y 22:00) y el cupo por noche en mesas: `mesas` (entero 1–200; por defecto 15) y `personasPorMesa` (entero 1–20; por defecto 2), más `toleranciaMin` (15), `ventanaDias` (30) y `limitePorTelefono` (2); lo lee `getReservas`, que completa con los valores por defecto lo que falte. `franjas` (franjas por día de antes de T8) y `cupo` (personas por noche, de T8) siguen en el esquema como campos opcionales LEGACY, que nadie lee, solo para que un documento viejo siga validando; guardar el horario en el panel los descarta. `demoraMinutos` (cocina-y-barra R4) es el tiempo tras el cual un ítem se considera demorado; sin valor, o si no es un entero positivo, se usa 20. |
| `users` | tokenIdentifier, email (minúsculas), nombre | Identidad de quien inicia sesión. `ensureUser` la crea y actualiza al iniciar sesión con los datos de Clerk (ADR-007, E1). Índices `by_token` y `by_email`. |
| `memberships` | userId opcional, email opcional, roleId, permisosExtra, sectores opcional, estado (`invitada`/`activa`/`desactivada`) | Personal del bar: vínculo entre un usuario y su rol. Una invitación es una membresía `invitada` con `email` normalizado y sin `userId`; `ensureUser` la pasa a `activa` y le asigna el usuario cuando entra con ese email verificado (ADR-007, E2). Un usuario tiene una sola membresía. Permisos efectivos = permisos del rol ∪ `permisosExtra`. `sectores` es la lista de ids de `productionSectors` que el miembro prepara (cocina-y-barra); vacío o ausente = todos. Índices `by_user`, `by_email`, `by_role`. |
| `roles` | clave, nombre, permisos, sistema | Conjuntos de permisos configurables. Por defecto: `mozo`, `encargado`, `cocina` y `dueno` (de sistema, todos los permisos, no editable). Índice `by_clave`. |
| `customers` | userId opcional, nombre, teléfono, email, consentimiento (versión, fecha) | Cliente registrado o datos mínimos de take away. |
| `auditLog` **libro** | userId, acción, entidad, entidadId, antes, después, motivo, autorizadoPor | Sin edición ni borrado. |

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
| `salonSectors` | nombre, nombreClave (minúsculas, único), activo. Salón, Vereda, Patio…; no son los sectores de producción |
| `tables` | numero (único, 1–999), sectorId opcional, qrId (aleatorio, 32 hex; el QR lleva `/m/<qrId>`, nunca el número), activa. El estado `libre`/`ocupada` se deriva de la sesión abierta |
| `tableSessions` | tableId, estado (`abierta`, `cerrada`), comensales, abiertaPor, abiertaEn, cerradaPor, cerradaEn, motivoCierre, division (opcional: partes, pagadas; partes iguales de pago-en-mesa, ADR-010). No tiene código: el ingreso lo habilita el mozo (ADR-003, enmienda). reservaId opcional (reservas T5): la reserva de la mesa, índice `by_reserva`; una reserva liga como mucho una sesión |
| `tableAccesses` | sessionId, tokenHash (sha256 del token del dispositivo), dispositivo, estado (`pendiente`, `activo`, `rechazado`, `revocado`, `vencido`), creadoEn (momento del pedido), resueltoPor, resueltoEn, finalizadoEn. Un pedido `pendiente` vence a los 10 minutos; hay como máximo 10 pendientes por sesión |
| `sessionPersons` | sessionId, nombre (recortado, 1–30 caracteres), nombreClave (minúsculas; único por sesión, sin distinguir mayúsculas), creadoEn. pago-por-items (T1): las personas son etiquetas de la sesión, no cuentas de usuario; las crea el mozo (`personas:crear`, `orders.create`) o un comensal con acceso válido (`personas:crearComensal`), solo en una sesión abierta. Nunca se borran. Hay como máximo 30 por sesión (también al crear un nombre nuevo desde `comandas:enviar`). Índices `by_session` (el orden de creación es el orden estable del reparto) y `by_session_nombre` |
| `waiterDevices` | nombre, secretoHash (SHA-256 del bearer secret), activo, creadoEn, ultimoUsoEn | Gateways ESP32 registrados. El secreto original se muestra una sola vez y nunca se persiste. Índice `by_secreto_hash`. |
| `waiterRemotes` | nombre, tableId, activo, creadoEn | Control remoto RF físico asociado a una mesa. |
| `waiterRemoteButtons` | remoteId, boton (A-D), codigo (hex 24 bits), motivo, activo, ultimoEventoEn | Mapeo explícito del código RF completo al botón y motivo. Índices `by_remote` y `by_codigo`. |
| `waiterCalls` | sessionId, tableId, motivo (`pedir_cuenta`, `quiero_pedir`, `necesito_algo`, `otro`), texto (solo "otro", hasta 80), origen (`pantalla`; `dispositivo` reservado), estado (`activo`, `atendido`, `cancelado`), accesoId, pagoId (pago-en-mesa T7: el llamado "Quiere pagar con efectivo/tarjeta: $ X" de un pedido de pago; motivo `otro`), creadoEn, atendidoPor, atendidoEn, msHastaVoy, canceladoEn. "Voy" cierra el llamado (`atendido`) y es la hora de atendido. Un solo llamado activo por mesa y motivo; `msHastaVoy` queda para reportes |

## Pedidos

| Tabla | Campos clave |
| --- | --- |
| `orders` | canal (`mesa`, `takeaway`, `vianda`), estado, creadoPor, motivoCancelacion opcional | Implementado. Los totales no se guardan: se calculan al leer desde los ítems no anulados. Llegan después, como campos opcionales: `sessionId` (mesas-y-sesiones), `customerId`, `retiroEn` y `formaDePagoElegida` (take-away). Los pedidos del mozo (comandas-mozo) llevan `sessionId` y `claveEnvio`: cada "Enviar" es un pedido nuevo de la sesión abierta, y `claveEnvio` hace que un reintento con la misma clave devuelva el mismo pedido. Índices `by_estado`, `by_session` y `by_clave_envio`. |
| `orderItems` | orderId, productId opcional, nombre, descripción opcional, variantes, precioUnitario, cantidad, notas opcional, sectores, estadoPreparacion, anulado, motivoAnulacion opcional, agregado opcional, personaIds opcional | Implementado. Snapshot del producto al pedir (nunca referencia viva): `variantes` es una lista de `{ grupoId, grupo, opcionId, opcion, precioAdicional }`; `sectores` es una lista de ids de `productionSectors`. `productId` solo sirve para saber si un producto tiene ventas; falta en el ítem de cobro de la libre, que no es un producto. `libre` (promo-libre, opcional): `{ promoId, nombre, rol }` con `rol` `cobro` (el ítem de la libre: monto fijo por persona, cantidad = personas, sin sector y nace `entregado`) o `porLaLibre` (un producto elegible marcado "va por la libre": precio $0 y foto de la libre); ausente en el resto. Anular el ítem `cobro` con ítems `porLaLibre` activos en la sesión se rechaza. `agregado` es verdadero en los ítems sumados con `orders:agregarItems` después de crear el pedido (cocina-y-barra RF3). Si el producto no tenía sectores, `sectores` guarda `barra` (cocina-y-barra L4). `personaIds` (pago-por-items S2 S3, opcional) son las personas de la sesión a las que se asignó el ítem; ausente o vacío = "sin asignar" (se divide en partes iguales entre todas las personas). Se pone al enviar la comanda "a nombre de" (`comandas:enviar`) o con `personas:asignar` (el mozo reemplaza la lista) o `personas:asignarComensal` (el comensal suma o quita UNA persona, idempotente, para que dos celulares no se pisen), que lo rechazan si el ítem está anulado, es de otra sesión, o tiene cobertura por ítem reservada o pagada (ADR-011; un pago en curso que cubre otros ítems, o un pago por monto, no lo bloquea). El reparto por persona no se guarda: `cuentaDeSesion` lo calcula con `allocate` sobre el neto de cada ítem (un ítem con neto 0 es bonificado y no suma a nadie) y lo devuelve como `porPersona` solo si la sesión tiene personas; sin personas la cuenta no cambia. `promo` (promos, opcional): foto de la promo aplicada al cargar el ítem en una mesa, `{ promoId, nombre, tipo, valor, descuentoPorUnidad[] (uno por unidad, en centavos), descuentoTotal, unidadesBonificadas }`; el precio con promo es el subtotal de lista menos `descuentoTotal`, y vencer, pausar, editar o borrar la promo después no la cambia. `promosDosPorUno` (opcional): ids de los 2x1 que contaron el ítem aunque su unidad no tuviera par, para completar el par con un pedido posterior y recontar al anular. Solo canal mesa; la promo es la base de los descuentos puntuales. Índices `by_order` y `by_product`. |
| `discounts` | sessionId, alcance (`sesion`, `item`), orderItemId opcional, itemsAfectados, tipo (porcentaje, monto), valor, origen (promo, manual, anfitrión, cupón), estado, motivo, aplicadoPor, autorizadoPor, idempotencyKey, creadoEn, anuladoPor/anuladoEn/motivoAnulacion opcionales, resueltoPor/resueltoEn/motivoResolucion opcionales (aprobación o rechazo) | Implementado (descuentos-puntuales T1 y T2). Los importes no se guardan: se calculan al leer desde `tipo`, `valor` e `itemsAfectados` (los ítems no anulados y sin pagar de la sesión al cargarlo, o el ítem elegido). `estado`: `aplicado`, `pendiente_aprobacion`, `rechazado`, `anulado`; solo `aplicado` cuenta. Con el límite por rol activo y superado se carga `pendiente_aprobacion`, que pasa a `aplicado` o `rechazado` al resolverlo quien tiene `discounts.approve`. Hoy solo se carga `origen` `manual`. Índices `by_session`, `by_estado` y `by_idempotency_key`. |
| `itemShares` | orderItemId, participante, fracción | Reparto de ítems compartidos al pagar por ítems. |

## Viandas

| Tabla | Campos clave |
| --- | --- |
| `mealMenus` | fecha, productId, guarniciones permitidas, precio, cupo, cierre |
| `mealOrders` | se modela como `orders` con canal `vianda` + referencia a `mealMenus` y guarnición elegida |

## Cobros

| Tabla | Campos clave |
| --- | --- |
| `payments` | sessionId u orderId, monto, propina, medio (`mercadopago`, `efectivo`, `transferencia`, `tarjeta`: solo pagos de mesa), estado, mpOrderId (orden de Mercado Pago, `ORD…`), mpPaymentId (id del recurso de Mercado Pago cuya lectura verificada asentó la fila: hoy el id de la orden), mpTransaccionId (transacción `PAY…` que mueve el dinero, la usan las devoluciones parciales), externalReference, idempotencyKey, registradoPor, reciboId, asignación (ítems, partes, monto) | El cobro manual de mesa (cuenta-en-vivo, ADR-009) creaba un pago `approved` por pedido, solo con `orderId`; desde pago-en-mesa T3 es un pago de sesión (los viejos se siguen leyendo). pago-en-mesa (ADR-010) agrega pagos de sesión: `sessionId`, `balanceHoldId` y `propina` opcionales; `orderId` queda como ancla y la cobertura por pedido se deriva. T3 agrega el estado `annulled` (un cobro manual de mesa anulado por encargado o dueño) con `anuladoPor`, `anuladoEn` y `motivoAnulacion`: no cuenta como cobrado. T7 (S15 S17): `accesoId` marca un pedido de pago del comensal (efectivo o tarjeta): `pending` sin `venceEn` bajo una reserva activa hasta que el mozo lo confirma (`approved`) o alguien lo cancela (`cancelled`). |
| `itemCoverage` | sessionId, itemId, holdId, paymentId opcional, personaId opcional, numerador, denominador, unidades, monto, estado (`reservada`, `pagada`, `liberada`), creadoEn, resueltaEn | pago-por-items T2 (ADR-011): lo que un pago de mesa por persona o por ítems cubre de UN ítem. Una fila por ítem y reserva; la cree `reservarPago` y la mueva el ciclo de la reserva: `reservada` (reserva activa) → `pagada` (pago aprobado) | `liberada` (pago fallido, cancelado o vencido, o cobro manual anulado). Solo cuentan `reservada` y `pagada` (menos las de un pago `refunded`): R1, la suma de `unidades` de un ítem no supera `UNIDAD` (mínimo común múltiplo de 1..30, así cualquier fracción 1/2..1/10 o parte 1/m es un entero). `monto` es el importe exacto en centavos que ese pago paga del ítem (R2); el último que completa el ítem paga lo que falta, así los importes suman el neto. `numerador`/`denominador` es lo que eligió quien paga (una persona: 1/m); `personaId` solo si fue la parte de una persona. Un pago sin filas es un pago por monto. Índices `by_session_estado` y `by_hold`. |
| `balanceHolds` | sessionId, paymentId, monto, estado (`activa`, `liberada`, `consumida`), parte, creadoEn, venceEn, resueltaEn | Reserva de saldo durante un pago en curso (ADR-010). Índices por sesión+estado (concurrencia) y por estado+venceEn (vencimiento). Vencer no libera sin consultar el pago real. |
| `refunds` | paymentId, monto, motivo, estado, mpRefundId, registradoPor, reciboId |
| `webhookEvents` **libro** | proveedor, idEvento, payload, procesado, error | Para idempotencia y conciliación. |
| `recibos` | numero (correlativo global), tipo (`pago`, `devolucion`), paymentId, refundId, reciboOriginalId (la devolución apunta al recibo del pago), orderId, customerId (viandas), emitidoEn, canal (`takeaway`, `viandas`), operacion, medio, estadoPago, lineas (nombre, variantes, cantidad, precioUnitario, total), total, montoDevuelto | Foto inmutable al emitirse: no se recalcula desde la carta ni se edita. El PDF se arma en el navegador. |
| `recibosContador` | ultimo | Fila única; se incrementa en la misma mutation que emite el recibo. |

## Caja

| Tabla | Campos clave |
| --- | --- |
| `cashShifts` | abiertaPor, fondoInicial, abiertaEn, cerradaPor, cerradaEn, efectivoContado, diferencia, explicación, estado |
| `cashMovements` **libro** | shiftId, tipo (venta, cobro, propina, ingreso, egreso, devolución, ajuste), medio, monto, referencia, registradoPor |

## Fidelización y gestión

| Tabla | Campos clave |
| --- | --- |
| `promos` | nombre, tipo (`porcentaje`, `monto`, `dosPorUno`, `libre`), valor (porcentaje 1–100, o centavos de descuento por unidad; sin uso en 2x1; en `libre`, centavos que paga cada persona), alcance (`producto`, `categoria`, `cuenta`), productIds/categoryIds opcionales, vigenciaDesde/vigenciaHasta ("AAAA-MM-DD", ambos incluidos), dias (0–6), horaDesde/horaHasta ("HH:MM", en la hora del bar, fin inclusivo al minuto), limiteUsos opcional, usosUsados, estado (`borrador`, `activa`, `pausada`, `vencida`), eliminada/eliminadaEn/eliminadaPor opcionales, creadoPor/creadoEn, actualizadoPor/actualizadoEn | Implementado (promos, ADR-013). Sin `acumulable` ni canales: nunca se acumulan entre sí y siempre son de mesa. El tipo `libre` (promo-libre) tiene alcance `producto` o `categoria`, no lleva `limiteUsos` y el motor automático nunca lo aplica: se carga explícito desde la comanda. Nace `activa` al guardar; `borrador` queda solo para filas heredadas. `eliminada` es un borrado lógico: la fila queda para que las fotos de los ítems y `usosUsados` tengan a qué apuntar, y el panel, el motor y Hoy la ignoran. `usosUsados` cuenta unidades bonificadas y se actualiza en la misma mutation que crea, anula o cancela el ítem. Índice `by_estado`. Reemplaza al `promotions` del diseño inicial. |
| `pointsLedger` **libro** | customerId, tipo (acreditación, canje, reversión, ajuste, vencimiento), puntos, paymentId o redemptionId, idempotencyKey |
| `rewards` | nombre, descripción, costoPuntos, productId opcional, disponible |
| `redemptions` | customerId, rewardId, códigoCupón, vence, usadoEn, validadoPor |
| `reservations` | fecha ("YYYY-MM-DD") y hora ("HH:MM", el minuto que eligió el comensal dentro de la ventana) en la hora del bar, inicioMs (instante UTC de esa hora), personas, mesas opcional (mesas que ocupa: ceil(personas / personasPorMesa) al reservar, guardadas para que cambiar el ajuste no mueva lo ya reservado; sin valor en reservas anteriores a T9, que se leen con el ajuste vigente), nombre, telefono (normalizado como take away), observaciones opcional, estado (`pendiente`, `confirmada`, `rechazada`, `cancelada`, `finalizada`, `no_presentada`; hoy se crea siempre `confirmada`), token (clave única del enlace propio del comensal, 128 bits), origen (`publico` | `staff`), creadaPor (usuario que la cargó por teléfono), llegadaEn, canceladaEn, noPresentadaEn. Índices: `by_fecha_hora` (ocupación de la noche, que lee todo el rango de la fecha, y agenda del día), `by_telefono` (límite por teléfono), `by_token`. Ocupan cupo `pendiente`, `confirmada` y `finalizada`; el cupo no se guarda, se suma por noche en mesas (ADR-012). Una función programada pasa a `no_presentada` a la hora elegida + tolerancia. `tableSessions.reservaId` guarda la vinculación a la mesa (asociar la pasa a `finalizada`) |
| `reservationSlots` | No se usa: la ventana y las mesas viven en `configuracion.reservas` y la ocupación se suma de `reservations` (ADR-012) |
| `reservationPushSubscriptions` | reservaId, endpoint, p256dh, auth, creadoEn | reservas T4: el dispositivo push del comensal para el recordatorio de una reserva (sin cuenta). Como mucho una fila por reserva; solo el token del enlace la crea o la quita. Índice `by_reserva` |
| `notificationDeliveries` (reservas) | `userId` pasa a opcional y se suma `reservaId` opcional | reservas T4: la cola de avisos admite como destinatario una reserva (recordatorio al comensal) además de un usuario. Unicidad por (clave, reservaId), índice `by_clave_reserva`; la de (clave, userId) no cambia |
| `stockItems` | productId, unidad, mínimo |
| `stockMovements` **libro** | stockItemId, tipo (entrada, salida, venta, ajuste, merma, devolución), cantidad, referencia, idempotencyKey |

## Relaciones clave

- Una sesión de mesa tiene muchos pedidos, accesos, llamados, pagos y reservas de saldo.
- Un pago puede cubrir ítems de varios pedidos de la misma sesión.
- Un descuento se aplica a la cuenta de la sesión o a un ítem; su reparto por ítem se calcula, no se guarda a mano.
- Saldos de caja, puntos y stock se calculan desde su libro.
