# reportes

Etapa: 5 · Riesgo: medio

## 1. Objetivo
Que el dueño vea cómo va el negocio con números que cuadran con la caja.

## 2. Alcance
- Ventas por día y período, producto, categoría, canal y medio de pago.
- Cobrado, pendiente, devoluciones, descuentos (por origen y por usuario), propinas.
- Rendimiento de promos, productos más vendidos, diferencias de caja, tiempos de llamados.
- Pantalla Hoy del panel.
- Exportación a CSV.

## 3. Fuera de alcance
Contabilidad. Comparación entre establecimientos.

## 4. Requisitos funcionales
- RF1. Filtros por rango de fechas según la zona horaria del bar.
- RF2. Exportar cada reporte.

## 5. Reglas de negocio
- R1. Los reportes salen de pedidos, pagos y movimientos registrados; nunca de los precios actuales de la carta.
- R2. Venta y cobro se informan por separado.
- R3. Las propinas no se suman a las ventas.
- R4. Los totales del día coinciden con el cierre de caja.

## 6. Validaciones
Rango máximo de 1 año por consulta.

## 7. Permisos
`reports.read`.

## 8. Estados y transiciones
No aplica.

## 9. Manejo de errores
Rangos grandes: se paginan o se generan en segundo plano.

## 10. Criterios de aceptación
Reglas con test; un día simulado cuadra con su caja.

## 11. Escenarios de prueba
- Cambio de precio no altera reportes pasados.
- Día con devolución y propina.

## 12. Dependencias
caja-diaria, pagos-mercadopago, descuentos-puntuales, promos.

## 13. Riesgos conocidos
Rendimiento de consultas: agregados diarios mantenidos al escribir.

## 14. Decisiones pendientes
Ninguna.
