# ADR-009: Pago manual de mesa, un pago por pedido

Estado: aceptada, 25/11/2026. Enmendada por [ADR-010](ADR-010-pagos-de-mesa-a-nivel-sesion.md) (26/11/2026): los pagos de mesa pasan a nivel sesión; el texto de abajo es el histórico.

## Contexto
cuenta-en-vivo necesita que el mozo registre un cobro simple de la mesa para que cerrar la mesa (mesas-y-sesiones R10) no pida siempre un motivo. El pago de mesa completo (en línea, parcial, por partes) es de pago-en-mesa. El esquema de `payments` solo vincula un pago a un pedido (`orderId`); una mesa tiene un pedido por cada "Enviar".

## Problema
Cómo registrar el cobro manual de una mesa sin cambiar el esquema de `payments` ni adelantar el diseño de pago-en-mesa.

## Alternativas
1. Saldo completo, un pago por pedido, sin `sessionId` en `payments` (recomendada).
2. Un solo pago por la sesión, con `sessionId`: exige cambiar el esquema y repartir el pago entre pedidos.
3. Pagos parciales del mozo: exige reservas de saldo y concurrencia, es decir, pago-en-mesa.

## Decisión
Alternativa 1, elegida por el dueño (25/11/2026): `comandas:cobrar` cobra todo el saldo de la sesión con efectivo o transferencia y crea un pago `approved` por cada pedido con saldo, por exactamente el saldo de ese pedido. Todo o nada: sin montos parciales. No emite recibo.

## Justificación
- No cambia el esquema ni la lógica de recibos, cobros y devoluciones, que ya trabajan por pedido.
- El monto sale de la cuenta del servidor; la suma cobrada es igual al saldo de la sesión.
- Deja los pagos parciales y de sesión para la feature que los necesita.

## Consecuencias
- Se rechaza, sin escribir nada, cobrar sin sesión abierta, sin saldo (doble toque), con un pago en proceso o con un pedido con saldo a favor (cobrar de más).
- Un saldo a favor se resuelve con una devolución antes de cobrar.
- pago-en-mesa necesitará pagos a nivel sesión (con `sessionId`, reservas de saldo y reparto entre pedidos) y deberá convivir con estos pagos por pedido; también hará que "en proceso" de una mesa deje de ser 0.
- Sin recibo de mesa, estos cobros no figuran en `recibos`.
- La cuenta de la sesión se calcula en `convex/_lib/cuenta.ts` y es la fuente del saldo para R10 y para el cobro.
