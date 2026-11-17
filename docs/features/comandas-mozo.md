# comandas-mozo

Etapa: 4 · Riesgo: medio

## 1. Objetivo
Que el mozo cargue los pedidos de cada mesa desde su celular, rápido.

## 2. Alcance
- Pantallas de mozo: Mis mesas, Mesa.
- Buscar producto, elegir variantes, cantidad y nota, enviar a cocina.
- Ver ítems de la mesa con su estado de preparación.
- Marcar entregado; anular ítem pendiente con motivo (si tiene permiso).

## 3. Fuera de alcance
Pedido hecho por el comensal.

## 4. Requisitos funcionales
- RF1. Cargar varios ítems y enviarlos juntos.
- RF2. Ver mesas abiertas con indicador de llamados y de ítems listos.

## 5. Reglas de negocio
- R1. Los ítems se agregan al pedido de la sesión abierta; no hay pedidos de mesa sin sesión.
- R2. El envío es idempotente: tocar dos veces "Enviar" no duplica.
- R3. Anular un ítem ya en preparación avisa a su sector.

## 6. Validaciones
Las de pedidos-core.

## 7. Permisos
`orders.create`; anular con `orders.cancel`.

## 8. Estados y transiciones
Ver pedidos-core.

## 9. Manejo de errores
Sin conexión al enviar: el envío no se da por hecho; se reintenta con la misma clave.

## 10. Criterios de aceptación
Reglas con test; cargar un pedido de 5 ítems en menos de 30 segundos en un celular.

## 11. Escenarios de prueba
- Doble toque en Enviar → un solo pedido.
- Cargar en mesa sin sesión → rechazado.

## 12. Dependencias
mesas-y-sesiones, pedidos-core, cocina-y-barra.

## 13. Riesgos conocidos
Adopción del personal: probar en el piloto.

## 14. Decisiones pendientes
Ninguna.
