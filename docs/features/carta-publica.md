# carta-publica

Etapa: 2 · Riesgo: bajo

## 1. Objetivo
Que cualquiera vea la carta desde el celular, sin cuenta y sin fotos.

## 2. Alcance
- Pantalla Carta con salto rápido por categoría.
- Pantalla Plato con variantes y precio final según lo elegido.
- Pantalla Hoy: vianda del día, promos vigentes, próximo show si está cargado.
- QR general del bar que abre la carta.

## 3. Fuera de alcance
Carrito (take-away). Fotos (cuando existan, se muestran).

## 4. Requisitos funcionales
- RF1. Lectura sin cuenta.
- RF2. Actualización en vivo al cambiar la carta.

## 5. Reglas de negocio
- R1. Productos inactivos no aparecen; agotados aparecen marcados y no se pueden elegir.
- R2. Sin foto, la tarjeta del producto queda completa: sin huecos ni imágenes de relleno.
- R3. El precio mostrado se calcula en el servidor con las mismas funciones que el pedido.

## 6. Validaciones
No aplica (solo lectura).

## 7. Permisos
Público, resuelto por tenant del host.

## 8. Estados y transiciones
No aplica.

## 9. Manejo de errores
Sin conexión: mensaje claro y reintento.

## 10. Criterios de aceptación
Reglas con test; se lee bien en un celular chico de día y de noche.

## 11. Escenarios de prueba
- Producto agotado no se puede seleccionar.
- Cambio de precio aparece sin recargar.
- Formato de precio argentino ($ 12.500).

## 12. Dependencias
carta-admin.

## 13. Riesgos conocidos
Ninguno relevante.

## 14. Decisiones pendientes
Ninguna.
