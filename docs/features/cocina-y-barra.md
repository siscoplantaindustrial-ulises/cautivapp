# cocina-y-barra

Etapa: 2 · Riesgo: medio

## 1. Objetivo
Que cada sector de producción vea su cola de trabajo y marque lo que prepara, sin ver montos.

## 2. Alcance
- Pantalla `/cocina` por sector: pedidos con hora, tiempo transcurrido, ítems, cantidades, variantes, notas y destino (mesa, take away, vianda).
- Ruteo automático de ítems por sector según el producto.
- Cambiar estado de ítem: en preparación, listo.
- Aviso sonoro de pedido nuevo y resaltado de demorados.
- Indicador de pedidos listos pendientes de entrega para mozos y mostrador.

## 3. Fuera de alcance
Comandera impresa. Tiempos estimados por plato.

## 4. Requisitos funcionales
- RF1. Cada sector ve solo sus ítems.
- RF2. Un pedido está listo cuando todos sus ítems no anulados lo están.
- RF3. Anulaciones y cambios se muestran en la cola con marca visible.

## 5. Reglas de negocio
- R1. La cocina nunca ve importes.
- R2. La cocina no puede anular ni borrar: solo cambiar estado de preparación.
- R3. Un pedido pasa a `listo` automáticamente cuando su último ítem queda listo.
- R4. Un ítem se considera demorado al superar el tiempo configurado (por defecto 20 minutos).

## 6. Validaciones
Transiciones de ítem válidas.

## 7. Permisos
`orders.prepare` filtrado por sectores asignados.

## 8. Estados y transiciones
Ítem: `pendiente` → `en_preparacion` → `listo`. Ver pedidos-core.

## 9. Manejo de errores
Sin conexión: banner visible; el sonido no reemplaza la información en pantalla.

## 10. Criterios de aceptación
Reglas con test; probado con dos pantallas (cocina y barra) y un pedido mixto.

## 11. Escenarios de prueba
- Pedido con plato y bebida aparece dividido por sector.
- Último ítem listo → pedido listo.
- La respuesta de la query de cocina no contiene campos de importes.
- Ítem anulado se muestra tachado y no cuenta para "listo".

## 12. Dependencias
pedidos-core.

## 13. Riesgos conocidos
Pantalla de cocina en un dispositivo compartido: sesión de usuario de cocina de larga duración.

## 14. Decisiones pendientes
Sectores reales (por defecto: cocina y barra). Tiempo de demora.
