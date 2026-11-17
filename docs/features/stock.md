# stock

Etapa: 5 · Riesgo: alto

## 1. Objetivo
Controlar por unidades lo que se cuenta (bebidas) y marcar agotado automáticamente.

## 2. Alcance
- Productos con stock por unidades.
- Libro `stockMovements`: entrada, salida, venta, ajuste, merma, devolución.
- Descuento automático al aceptar un pedido.
- Alerta de mínimo y agotado automático en la carta.

## 3. Fuera de alcance
Recetas e insumos.

## 4. Requisitos funcionales
- RF1. Cargar entradas y ajustes con motivo.
- RF2. Ver existencias y movimientos.

## 5. Reglas de negocio
- R1. Las existencias se calculan del libro.
- R2. El descuento por venta es idempotente por ítem.
- R3. Sin existencias, el producto pasa a agotado.
- R4. Anular un ítem antes de prepararlo repone stock; después, no (se registra como merma si corresponde).
- R5. Ajustes y mermas exigen motivo y se auditan.

## 6. Validaciones
Cantidades enteras.

## 7. Permisos
`products.availability` para movimientos; ajustes con `settings.manage`.

## 8. Estados y transiciones
No aplica.

## 9. Manejo de errores
Venta con stock cero por carrera: se acepta y queda en negativo con alerta, para no frenar el salón.

## 10. Criterios de aceptación
Reglas con test.

## 11. Escenarios de prueba
- Dos ventas simultáneas de la última unidad.
- Anulación antes y después de preparar.

## 12. Dependencias
pedidos-core, auditoria.

## 13. Riesgos conocidos
Carga inicial desactualizada.

## 14. Decisiones pendientes
Qué productos se controlan al inicio.
