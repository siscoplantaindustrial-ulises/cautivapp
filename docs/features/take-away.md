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
- R6. Límite de pedidos sin pagar por teléfono abiertos a la vez (por defecto 2), contra pedidos falsos. No cuentan los pedidos ya pagados online; sí los que esperan su pago online o se pagan al retirar.

## 6. Validaciones
Teléfono argentino válido; nombre 2–60 caracteres; franja dentro del horario y con la anticipación mínima.
- Blindaje QA: guardar la configuración (`configuracion.takeAway`) y pausar o reanudar (`configuracion.takeAwayPausa`) dejan una fila de auditoría con `antes` y `despues`.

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

## 14. Decisiones tomadas
- Horario: franjas por día de la semana, editables en `/panel/pedidos/configuracion` (`settings.manage`). Una franja puede terminar después de medianoche. Sin horario cargado, el take away está cerrado.
- Tiempo de preparación y anticipación mínima: 20 minutos cada uno por defecto, editables desde el panel (enteros de 1 a 240).
- "Lo antes posible" = ahora + tiempo de preparación. Las franjas se ofrecen cada 15 minutos, desde ahora + anticipación hasta el fin de la franja o el cierre del día del bar.
- R1 rige al confirmar: con el take away cerrado o pausado no se ofrecen franjas ni se confirma.
- Pedido desde la pestaña "Take away" (`/take-away`); la carta del QR es solo de consulta. Seguimiento: página en vivo (`/take-away/pedido/<token>`), sin push al cliente. Muestra estado, hora de retiro, pedidos antes, ítems y total a pagar al retirar. El cliente puede cancelar mientras el pedido está `pendiente`.
- Rechazar un pedido ya pagado online devuelve el total por Mercado Pago (blindaje-qa S9): se crea la devolución con el mismo camino que la pestaña Pagos (clave idempotente, una sola vez aunque se rechace dos veces) y queda auditada (`payments.refund`). La pantalla avisa "El pedido ya está pagado: se devuelve el total por Mercado Pago.". Si Mercado Pago no puede devolverla, el pago queda marcado para revisión en Pagos. Un pedido sin pagar o a pagar al retirar se rechaza como antes. Aceptar un pedido deja una fila de auditoría (`orders.accept`).
- R5: cada 15 minutos se marcan para revisión los pedidos abiertos cuyo retiro es anterior al último cierre del día. En el panel aparecen en "Para revisar" y se pueden rechazar con motivo.
- Doble toque en "Confirmar pedido": el mismo carrito, retiro y teléfono dentro de 30 s devuelve el pedido recién creado (no cuenta dos veces contra el límite).
- "Lo antes posible" se rechaza si, con la preparación, el retiro cae fuera del horario o después del cierre del día ("Con la demora de preparación el pedido saldría después del cierre…").
- Cancelar un pedido ya cancelado: "Este pedido ya está cancelado." (`INVALID_TRANSITION`).
- El horario admite hasta 50 franjas y no admite franjas repetidas (`INVALID_INPUT`).
- El teléfono del perfil (`customers`) se valida con la misma regla que take-away, viandas y reservas (+54 y 10 dígitos).
- R6: el teléfono se normaliza (+54 y 10 dígitos), así todas las formas de escribir el mismo número cuentan juntas. El límite es 2 pedidos abiertos.
- Pago al retirar: "Entregado y cobrado" registra quién cobró y cuándo. El cobro se integra a la caja con caja-diaria.
