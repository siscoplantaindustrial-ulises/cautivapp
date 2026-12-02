# pagos-mercadopago

Etapa: 3 · Riesgo: alto

## 1. Objetivo
Cobrar online con Mercado Pago sin cobrar de más, sin duplicar y sin perder cobros.

## 2. Alcance
- Prueba técnica previa: preferencia + webhook en HTTP action de Convex + consulta de pago.
- Crear preferencia de Checkout Pro con monto del servidor y `external_reference` propia.
- Webhook: validar firma, guardar evento, consultar el pago, verificar monto, moneda, referencia.
- Pagos manuales: efectivo y transferencia al alias, registrados por el personal.
- Devoluciones totales y parciales desde el panel. Una devolución total de un pedido take-away o vianda todavía abierto y sin otro cobro lo cancela solo ("Devolución total: <motivo>"; en Mercado Pago, cuando confirma la devolución).
- Conciliación: tarea programada que reconsulta pagos pendientes y procesa eventos fallidos.
- Habilitar pago online en take-away y viandas.
- Credenciales de Mercado Pago por despliegue (una cuenta por bar, a nombre del dueño).

## 3. Fuera de alcance
Pago en mesa y reservas de saldo (pago-en-mesa). Propina (pago-en-mesa). Checkout Bricks.

## 4. Requisitos funcionales
- RF1. Iniciar pago y redirigir a Checkout Pro.
- RF2. Mostrar "procesando" al volver, y el resultado real cuando llega.
- RF3. Registrar pago manual.
- RF4. Devolver total o parcialmente con motivo.

## 5. Reglas de negocio
- R1. Un pago queda `approved` solo tras consultar su estado en la API a partir del webhook.
- R2. La URL de retorno nunca cambia el estado de un pago.
- R3. El mismo id de pago procesado dos veces no crea efectos dobles.
- R4. Webhook con firma inválida: rechazado y registrado.
- R5. Monto, moneda o referencia que no coinciden: el pago queda en revisión y se avisa al dueño.
  - Cada revisión guarda un código de causa. El panel muestra una frase corta en castellano llano que dice qué pasó y qué hacer; el detalle técnico, con el id de Mercado Pago, queda aparte.
  - Quien tiene `payments.refund` la marca como solucionada, con un motivo obligatorio. Queda en la auditoría (`payments.revisionResolve`) y baja el contador de la pestaña Pagos.
  - Un "canceled" de Mercado Pago sobre un pago que ya estaba vencido se ignora: no hay plata en juego (panel-mobile-y-pagos S4).
- R6. Un pago aprobado no vuelve a pendiente.
- Rechazar un pedido take-away pagado online (blindaje-qa S9) crea una devolución por lo no devuelto del pago de Mercado Pago, con el mismo envío que una devolución del panel. Si Mercado Pago la rechaza o no responde, el pago queda marcado para revisión (auditoría `payments.revision`) en lugar de quedar aprobado en silencio; el pedido ya está cancelado.
- R7. La suma devuelta nunca supera lo cobrado; la devolución referencia el pago y no lo borra.
- R8. Un pago manual registra quién lo cargó y el medio; no es una confirmación externa.

## 6. Validaciones
Monto > 0; idempotencyKey por intento; firma del webhook.

## 7. Permisos
Público para iniciar el propio pago; `payments.register` para manuales; `payments.refund` para devoluciones.

## 8. Estados y transiciones
`created` → `pending` → `processing` → `approved` | `rejected`; `pending` → `expired` | `cancelled`; `approved` → `partially_refunded` → `refunded`. Ninguna otra.

Pagos de mesa (pago-en-mesa T10, ADR-010): un pago `pending` se cancela pidiéndole primero a Mercado Pago que cancele la orden y leyéndola de nuevo; si ya estaba cobrada se aprueba por el camino normal y la cancelación se rechaza. Un pago de mesa dura 15 minutos (take-away y viandas, 30).

## 9. Manejo de errores
Mercado Pago no responde: el pago queda pendiente y la conciliación lo reintenta. Al cliente se le ofrece pagar en el local.

## 10. Criterios de aceptación
Reglas y transiciones con test; probado con credenciales de prueba: aprobado, rechazado, pendiente, devolución parcial y total.

## 11. Escenarios de prueba
- Webhook duplicado → un solo movimiento.
- Webhook con monto distinto → en revisión.
- Retorno con `status=approved` en la URL sin webhook → sigue pendiente.
- Devolución mayor a lo cobrado → rechazada.
- Webhook llega antes que el retorno del usuario.

## 12. Dependencias
pedidos-core, auditoria, avisos.

## 13. Riesgos conocidos
Cambios en la API o en la firma de webhooks de Mercado Pago: revisar documentación vigente al implementar.

## 14. Decisiones pendientes
Cuenta y credenciales de Mercado Pago del bar. Dónde se guardan las credenciales de cada fork (variables de entorno del despliegue o una tabla cifrada en la base): antes estaban en una tabla por establecimiento y ADR-008 la descartó.

## Pago de mesa (pago-en-mesa T2)
Los pagos de mesa son filas con `sessionId` y una reserva de saldo (ADR-010). Mercado Pago cobra `monto + propina`; la aprobación consume la reserva y no toca pedidos take-away ni viandas; vencer o conciliar consulta a Mercado Pago antes de liberar la reserva; un pago tardío con excedente queda en revisión con aviso al dueño.
