# take-away

Etapa: 2 · Riesgo: medio

## 1. Objetivo
Que un cliente pida para retirar desde el celular y el bar lo gestione desde el panel.

## 2. Alcance
- Carrito desde la carta con variantes y notas.
- Datos: nombre y teléfono (precargados si tiene cuenta).
- Retiro lo antes posible o en una franja dentro del horario de take away.
- Pago al retirar en esta etapa; pago online se habilita con pagos-mercadopago.
- Seguimiento en el celular: recibido, aceptado, en preparación, listo para retirar.
- Panel: cola por estado con aviso sonoro; aceptar, rechazar con motivo, marcar entregado y cobrado.
- Pausar y reanudar take away.

## 3. Fuera de alcance
Envío a domicilio.

## 4. Requisitos funcionales
- RF1. Armar carrito, confirmar y seguir el pedido sin cuenta, con un enlace propio.
- RF2. El bar acepta o rechaza; el cliente ve el resultado al instante.

## 5. Reglas de negocio
- R1. Fuera del horario o con take away pausado no se confirma un pedido.
- R2. Con pago al retirar, el pedido entra a la cola al confirmarse y se cobra al entregar.
- R3. Con pago online, el pedido entra a la cola cuando el pago queda aprobado.
- R4. El enlace de seguimiento lleva un token aleatorio y solo muestra ese pedido.
- R5. Un pedido no retirado al cierre del día queda marcado para revisión.
- R6. Límite de pedidos sin pagar por teléfono abiertos a la vez (por defecto 2), contra pedidos falsos.

## 6. Validaciones
Teléfono argentino válido; nombre 2–60 caracteres; franja dentro del horario y con la anticipación mínima.

## 7. Permisos
Público para pedir; `orders.read` y `orders.cancel` para el panel.

## 8. Estados y transiciones
`pendiente` → `aceptado` → `en_preparacion` → `listo` → `entregado`; `pendiente` → `cancelado` (rechazo del bar o del cliente antes de aceptar).

## 9. Manejo de errores
Producto agotado al confirmar: se indica cuál y se ofrece quitarlo.

## 10. Criterios de aceptación
Reglas con test; pedido de punta a punta probado con pago al retirar.

## 11. Escenarios de prueba
- Pedido con take away pausado → rechazado.
- Enlace de seguimiento de otro pedido con token alterado → no encontrado.
- Tercer pedido sin pagar con el mismo teléfono → rechazado.

## 12. Dependencias
pedidos-core, cocina-y-barra, avisos.

## 13. Riesgos conocidos
Pedidos falsos con pago al retirar.

## 14. Decisiones pendientes
Horario de take away, tiempo de preparación y anticipación mínima (por defecto 20 minutos).
