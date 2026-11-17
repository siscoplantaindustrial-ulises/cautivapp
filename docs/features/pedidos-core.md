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
Cantidad entera 1–99; variantes según mínimo y máximo del grupo; notas hasta 140 caracteres.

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
