# ADR-010: Pagos de mesa a nivel sesión y reservas de saldo

Estado: aceptada, 26/11/2026. Enmienda ADR-009.

## Contexto
ADR-009 dejó el cobro manual de mesa como un pago por pedido, por el saldo completo. pago-en-mesa necesita que la mesa se pague desde el celular completa, en partes iguales o por monto, con propina, y que el mozo cobre parcial. Dos personas pueden pagar a la vez, así que hace falta reservar saldo mientras un pago está en curso.

## Problema
Cómo registrar pagos que no pertenecen a un pedido, sin romper recibos, devoluciones, descuentos ni los pagos de take-away y viandas, que siguen siendo por pedido.

## Alternativas
1. Repartir cada pago de mesa en una fila por pedido al aprobarse: guarda a mano algo derivable y se desincroniza si cambia la cuenta (ítem anulado, comanda nueva).
2. Pago a nivel sesión con la cobertura de cada pedido derivada (recomendada).
3. Tabla aparte de pagos de mesa: duplica la máquina de estados, la conciliación y los webhooks de `payments`.

## Decisión
Alternativa 2, decisión del agente (L4 de pago-en-mesa):

- Un pago de mesa es una fila de `payments` con `sessionId`. `orderId` sigue siendo obligatorio (así devoluciones, Mercado Pago y el esquema existente no cambian): es solo un ancla, un pedido de la sesión. Las filas con `sessionId` **no** son pagos de ese pedido: `cobrosDelPedido`, `enProcesoDelPedido` y `pedidoCobrado` las ignoran por pedido.
- La cobertura por pedido se **deriva**, nunca se guarda: los pagos recibidos de la sesión (netos de devoluciones) cubren los pedidos del más viejo al más nuevo, cada uno hasta lo que todavía debe (`cubrirEnOrden` en `_lib/pagosSesion.ts`, usado por `cuentaConPedidos`). Un pedido está pagado si lo que cobró por sí mismo más su parte cubierta llega a su total. `pedidoCobrado`, el `pagado` de los ítems y los descuentos leen eso. Take-away y viandas no tienen pagos de sesión: nada cambia para ellos.
- La propina vive aparte en `payments.propina`; nunca entra en `monto`, en el saldo ni en la ecuación de venta.
- `balanceHolds` (`activa` → `consumida` | `liberada`): una reserva por pago iniciado, con sesión, monto, `venceEn`, `paymentId` opcional y `parte` (es una parte de la división). Se crea en la misma mutation que cotiza (`reservarPago`), que lee el saldo y las reservas activas: dos pagos simultáneos no reservan más que el saldo disponible (saldo menos reservas activas). Vencer **no** libera: T2 consulta el pago real (ADR-004, R5) y recién entonces llama a `liberarReserva`.
- La cuenta cuenta las reservas activas y los pagos de sesión en proceso dentro de `enProceso` (un pago bajo una reserva activa se cuenta una vez, como reserva). Así se mantiene `consumo − descuentos = cobrado − devuelto + en proceso + saldo`, y "falta" baja al instante al reservar.
- Partes iguales: `tableSessions.division = { partes, pagadas }` y nada más. Cada parte = `allocate(saldo disponible, partes que faltan tomar)`; las comandas nuevas las absorben las partes restantes. Se puede cambiar (2 a 30 participantes) solo mientras no haya parte pagada ni en curso.
- "Pagada" se deriva: saldo 0, nada en proceso y algo pagado. La mesa sigue abierta; cerrar la mesa o aplicar/anular/aprobar un descuento se rechaza con una reserva activa o un pago en proceso. R10 (motivo si hay saldo) no cambia.

## Cómo enchufan T2 y T3
- T2 (Mercado Pago): `reservarPago` → crear la intención de pago con `sessionId`, `balanceHoldId` y `propina` (y `vincularPagoAReserva`); al aprobarse, `consumirReserva`; al vencer o fallar, consultar a Mercado Pago y después `liberarReserva`; un pago tardío sin reserva se acepta si hay saldo, si no queda en revisión.
- T3 (manual): el mozo registra un pago `approved` con `sessionId` (parcial o total, con `registradoPor`), tras `reservarPago`/`consumirReserva` o por el saldo disponible, e idempotente por clave. Reemplaza a `comandas:cobrar`, que delega en el cobro de sesión (ver T3 abajo).

## Consecuencias
- Cambio de esquema solo con campos opcionales y una tabla nueva: las filas existentes siguen siendo válidas.
- Los pagos de sesión no emiten recibo de mesa (sin recibo de mesa, como en ADR-009) y sus devoluciones se leen por `paymentId`.
- El código que consulta `payments` por `orderId` (conciliación, `pagosOrden`) verá las filas ancla: T2 y T3 deben filtrar por `sessionId` donde corresponda.
- Una cobertura sobrante (el pedido bajó después de pagarse) queda como saldo negativo (crédito), igual que antes.
- Alternativa descartada para esta tarea: `orderId` opcional; obliga a tocar devoluciones, recibos y Mercado Pago en esta etapa.

## T2: Mercado Pago de la mesa (implementado)
- `pagosMesa:pagar` (comensal con acceso, `clave` de cliente): en una sola mutation cotiza, reserva (`reservarPago`), inserta el pago de sesión (`created`, ancla = último pedido no cancelado de la mesa, `propina` aparte, clave `mesa:<sesión>:<clave>` indexada) y programa `pagosOnline:crearOrden`, que cobra `monto + propina`. `pagosMesa:pago` expone el estado y el checkout.
- Aprobación (`aplicarPago`): una fila con `sessionId` consume su reserva (`consumirReserva`, que avanza "faltan N de M" si era una parte) y nunca toca take-away, viandas ni recibos. El monto de Mercado Pago se compara con `monto + propina`.
- Vencimiento: la reserva no se libera por tiempo. `vencer` consulta a Mercado Pago, aplica lo informado y recién entonces `vencerIntento` expira y libera. Rechazado, vencido o cancelado por Mercado Pago libera la reserva. Un intento `created` (la orden de MP nunca se creó) se libera por conciliación solo pasados `2 × VENCE_MS` (la orden no puede seguir viva).
- Pago tardío (reserva ya liberada o fila cerrada): se registra una fila aprobada de sesión; si el saldo la cubre se acepta (una parte tardía suma a la división, sin pasar de `partes`); si deja la mesa en saldo negativo queda en revisión con el código `pago_duplicado` y motivo "pago tardío con excedente en la mesa", con aviso al dueño. No se agregó un código nuevo: `textosRevision` (`bars/`) es un `Record` exhaustivo fuera de esta tarea.

## T3: cobro manual y anulación (implementado)
- `pagosMesa:cobrarManual` (`payments.register`; `comandas:cobrar` delega con `forma: todo`): el mozo cobra efectivo o transferencia de la sesión abierta: todo el saldo, una parte o un monto, con propina opcional aparte. En una sola mutation cotiza, toma una reserva (`reservarPago`), inserta el pago `approved` de sesión (ancla = último pedido no cancelado, `registradoPor`, clave `manual-mesa:<sesión>:<clave>`), la consume (una parte avanza "faltan N de M") y audita `payments.register`. La misma clave devuelve el primer cobro sin tocar nada. Nunca supera el saldo disponible (R9; las reservas activas cuentan); "todo" se rechaza mientras haya algo en proceso. No exige caja abierta (caja-diaria pausada).
- Cambia respecto de ADR-009: el cobro del saldo completo es UN pago de sesión y no uno por pedido; `comandas:cobrar` devuelve `{ pagos: 1, total }`. Ya no se rechaza por "saldo a favor" en un pedido: la sesión cobra exactamente su saldo.
- Anulación (`pagosMesa:anular`, permiso nuevo `payments.void`, solo encargado y dueño): un cobro manual aprobado de una sesión abierta pasa `approved → annulled` con motivo obligatorio (recortado, hasta 500 caracteres); sale de `pagado` y del saldo, una parte pagada vuelve a la división, queda auditado (`payments.void`, con motivo) y avisa a los dueños (sin montos). Se agregó el estado `annulled` y no se reutilizó `refunded`: la devolución es plata que sale por la caja o por Mercado Pago y vive en devoluciones; la anulación corrige una carga equivocada sin movimiento de dinero. Los pagos de Mercado Pago, los de un pedido suelto y los ya devueltos se rechazan. Anular dos veces devuelve el primer resultado.

## T7: efectivo y tarjeta elegidos por el comensal (implementado)
- Medio nuevo `tarjeta` (una sola opción, L13), solo para pagos de mesa. `medioManualValidator` (efectivo/transferencia) sigue siendo el de take-away, viandas y `comandas:cobrar`; `pagosMesa:cobrarManual` usa `medioMesaValidator` (suma `tarjeta`). Anular un cobro `tarjeta` aprobado funciona igual que uno en efectivo.
- Pedido de pago (`pagosMesa:pedirPago`, comensal con acceso): en una mutation cotiza, reserva (`reservarPago`, `venceEn` muy lejano), inserta un pago de sesión `pending` (medio efectivo|tarjeta, `accesoId` del comensal, sin `venceEn`, clave `pedido-mesa:<sesión>:<clave>`) y crea el llamado al mozo (`waiterCalls.pagoId`). Un pedido abierto por comensal (otro comensal puede tener el suyo): la reserva no se libera sola, así que un pedido olvidado trabaría saldo; con un solo pedido por comensal el daño queda acotado y el mozo siempre puede cancelar.
- Nada lo libera por tiempo: la fila no es de Mercado Pago ni tiene `venceEn`/`mpOrderId`; `vencimientos` de la conciliación ahora lee solo `venceEn > 0` (antes una fila `pending` sin `venceEn` entraba al rango); `vencer`, `crearOrden`, `consultar` y `vencerIntento` ya la dejaban intacta.
- "Cobrado" (`pagosMesa:confirmarPedido`, `payments.register`): `pending → approved` (los pasos `pending → processing → approved` se validan con la tabla cerrada, que no cambió), `registradoPor`, consume la reserva (una parte avanza la división), cierra el llamado (`atendido`) y audita `payments.register`. Doble toque: mismo resultado con `yaCobrado`. Cancelar (`pagosMesa:cancelarPedido` del mozo, `pagosMesa:cancelarMiPedido` del comensal que lo pidió): `pending → cancelled`, libera la reserva, cierra el llamado (`cancelado`); idempotente (`yaCancelado`). Confirmar uno cancelado o cancelar uno cobrado se rechaza con mensaje.
- `pagosMesa:estado` suma `pedidos` (los propios del comensal, con `propio: true`) y `estadoDeMesa`/`cobrosDeMesa` los de toda la mesa. Un pedido pendiente cuenta como reservado/en proceso (S12, cierre y descuentos siguen igual).
