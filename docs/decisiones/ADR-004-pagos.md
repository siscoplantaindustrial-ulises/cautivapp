# ADR-004: Pagos

Estado: aceptada, 16/11/2026

## Contexto
Se cobra online (take away, viandas, mesa) y en el salón (efectivo, transferencia). Varias personas pueden pagar partes de una misma cuenta al mismo tiempo.

## Problema
Cobrar sin cobrar de más, sin perder cobros y con trazabilidad completa.

## Alternativas
1. Checkout Pro, confirmación por URL de retorno.
2. Checkout Pro, confirmación por webhook verificado contra la API.
3. Checkout Bricks embebido.

## Decisión
Alternativa 2.

## Justificación
- La URL de retorno es manipulable y puede no llegar.
- Checkout Pro acepta tarjetas, dinero en cuenta y pagos sin cuenta de Mercado Pago, y es lo más rápido de integrar. Bricks queda como mejora si hace falta checkout embebido.
- La transferencia bancaria no está en Checkout Pro: se registra a mano en caja contra el alias del bar.

## Consecuencias
- Estados de pago: `created`, `pending`, `processing`, `approved`, `rejected`, `expired`, `cancelled`, `refunded`, `partially_refunded`, con transiciones cerradas. Uno aprobado nunca vuelve a pendiente.
- Durante un pago en curso el monto queda en una reserva de saldo. La reserva no se libera por tiempo sin consultar antes el estado real del pago.
- Un pago aprobado después de liberar su reserva se acepta si hay saldo; si genera excedente, queda en revisión con alerta al dueño para devolverlo. Nunca se ajusta un saldo a mano.
- Toda notificación se guarda en `webhookEvents` y se procesa de forma idempotente por id de pago.
- Las devoluciones son movimientos nuevos que referencian el pago original.
- API de Mercado Pago: Orders (T9, 20/11/2026; Mercado Pago anunció que las funciones nuevas solo estarán en Orders y mantiene Preferencias solo como soporte). Un intento de pago es una orden Checkout Pro (`POST /v1/orders`, `processing_mode: manual`, vence a los 30 minutos con `expiration_time`); se consulta con `GET /v1/orders/{id}` y se devuelve con `POST /v1/orders/{id}/refund` (vacío = total; parcial = una transacción con su monto). El webhook es el evento "Order (Mercado Pago)" (`type=order`, también se acepta `orders_v2`); la firma se calcula con `data.id` tal como llega y, si no coincide, en minúsculas. Los montos viajan como cadenas decimales ("1234.50") y se convierten sin números de coma flotante. Una orden cancelada por vencimiento deja el intento `expired`; una cancelada sin dinero movido, `cancelled` (desde `pending`) o `rejected` (desde `processing`). Una devolución hecha por fuera de la app deja el pago en revisión.
