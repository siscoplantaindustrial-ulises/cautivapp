# viandas

Etapa: 2 · Riesgo: medio

## 1. Objetivo
Publicar el menú de viandas, tomar pedidos con guarnición y que la cocina sepa qué preparar.

## 2. Alcance
- Panel: menú por día o semana con plato, guarniciones permitidas, precio, cupo y hora de cierre.
- Cliente con cuenta: ve los menús cargados, elige plato, guarnición, cantidad y franja de retiro.
- Pago al retirar en esta etapa; online con pagos-mercadopago.
- Panel: lista del día con cliente, teléfono, plato, guarnición, forma de pago y estado; totales por plato y guarnición.
- Reservar con días de anticipación si la semana está cargada.

## 3. Fuera de alcance
Envío a domicilio (el modelo no debe impedirlo).

## 4. Requisitos funcionales
- RF1. Cargar, copiar y editar menús por día.
- RF2. Pedir y cancelar antes del cierre.
- RF3. Lista y totales del día para cocina.

## 5. Reglas de negocio
- R1. Pedir una vianda requiere cuenta.
- R2. Pasado el cierre de un día no se aceptan ni cancelan pedidos para ese día.
- R3. El cupo se descuenta en la misma transacción que crea el pedido: dos pedidos simultáneos nunca lo superan.
- R4. La guarnición debe estar entre las permitidas del plato de ese día.
- R5. Cancelar antes del cierre libera el cupo.
- R6. Los totales por guarnición coinciden con la suma de pedidos no cancelados.
- R7. Editar el precio de un menú con pedidos no cambia esos pedidos.

## 6. Validaciones
Cupo entero ≥ 1; cierre anterior a la primera franja de retiro; cantidad 1–10.
- Blindaje QA: el precio de un plato admite hasta el mismo tope que la carta ($100.000.000), el cupo hasta 500 viandas y no puede haber dos platos con el mismo nombre el mismo día (sin importar mayúsculas ni espacios; `CONFLICT`). Guardar la franja de retiro y el cierre (`configuracion.viandas`) y cambiar el precio de un plato (`viandas.priceChange`) quedan auditados. Quitar un plato pide confirmación en el panel.

## 7. Permisos
Cliente para pedir; `orders.read` para la lista; `products.write` para cargar menús.

## 8. Estados y transiciones
`aceptado` → `listo` → `entregado`; `aceptado` → `cancelado` antes del cierre.

## 9. Manejo de errores
Cupo agotado o cierre pasado: mensaje claro con el próximo día disponible.

## 10. Criterios de aceptación
Reglas con test; un día completo probado: carga, pedidos, lista, retiro.

## 11. Escenarios de prueba
- 10 pedidos simultáneos con cupo 8 → 8 aceptados.
- Pedido a las 11:01 con cierre 11:00 → rechazado.
- Guarnición de otro día → rechazada.

## 12. Dependencias
pedidos-core, roles-y-acceso, avisos.

## 13. Riesgos conocidos
Reservas sin retirar cuando el pago es al retirar.

## 14. Decisiones tomadas
- Cierre: una sola hora para todos los días, configurada junto con la franja de retiro (11:00 por defecto) en "Horario de viandas", `/panel/viandas/menu`. Se guarda con `settings.manage`; con otro permiso se ve en solo lectura. El menú de cada día solo tiene platos.
- Cupo: por plato del día; cuenta viandas (unidades), no pedidos.
- Franja de retiro: una sola, establecida en la configuración (12:00 a 14:00 por defecto mientras no se configure), termina el mismo día y el cierre es anterior a su inicio. El cliente no la elige; el pedido guarda la franja vigente al pedir.
- Anticipación: solo hoy y mañana (calendario del bar).
- Platos y guarniciones: catálogo propio de viandas, no la carta. El pedido guarda su copia de plato, guarnición y precio (R7) en `orders.vianda`, sin `orderItems`.
- Un pedido de vianda nace `aceptado`. No dispara el aviso de "pedido nuevo": la cocina trabaja con la lista y los totales del día.
- El teléfono sale del perfil del cliente o se carga en el pedido.
- Permisos del panel: `products.write` carga menús, `orders.read` ve la lista, `orders.prepare` marca lista, `orders.cancel` entrega y cobra o cancela con motivo (auditado).
- Los pedidos de viandas solo se gestionan desde Viandas: las acciones genéricas de pedidos los rechazan y no aparecen en "Listos para entregar".

Detalle y evidencia: `odd/tasks/viandas.md`.
