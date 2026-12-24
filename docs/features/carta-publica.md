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
Público, sin sesión.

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

## 15. Implementación
- **Lectura pública (RF1, R1)**: `convex/cartaPublica.ts` expone tres `publicQuery` sin sesión, fijadas en `PUBLIC_LEVEL`. `carta` devuelve las categorías activas en orden con sus productos activos y omite las categorías que quedan vacías. `plato` recibe el id de la URL como texto y devuelve `null` si es inválido, de otra tabla o no es público. `precio` devuelve `{ total, completa }` para una selección. Solo salen campos públicos: nombre, descripción, precio, etiquetas, `fotoUrl` (o `null`, R2), `disponible` y si tiene variantes.
- **Precio (R3)**: `convex/_lib/precio.ts` `calcularPrecio` es la regla única: precio base más el adicional de cada opción elegida. Rechaza (`INVALID_INPUT`) opciones desconocidas, inactivas, repetidas o por encima del máximo de su grupo. `completa` es falso mientras falte el mínimo de algún grupo; un grupo obligatorio pide al menos una opción aunque su mínimo sea 0. **pedidos-core debe calcular el precio de cada ítem con esta misma función.**
- **En vivo (RF2)**: las pantallas usan `useQuery`, así que un cambio de precio o de disponibilidad aparece sin recargar.
- **Pantallas**:
  - `/carta`: salto rápido por categoría. Un agotado se ve tachado con la marca "Agotado" y no abre el plato (S13).
  - `/carta/[id]`: variantes (radio si el máximo es 1, casillas si no) y total pedido al servidor. Con el plato agotado, las opciones quedan deshabilitadas. Exporta `instant = false` porque la navegación del comensal lee la URL y una ruta con id variable no tiene página prerenderizada.
  - `/` (Hoy): secciones de vianda del día y promos. Promos (promos T4) lista las vigentes de hoy con su beneficio, a qué aplican, la franja y "solo en el salón" (`promosPublicas:vigentes`, sin sesión); sin ninguna muestra "Hoy no hay promos cargadas." La sección de próximo show no aparece hasta que shows cargue uno; viandas llena la suya. La carta no lleva rótulos de promo.
- **Sin conexión (§9)**: si no se cargó nada, aparece el mensaje "Sin conexión" con el botón "Reintentar", que recarga la página. Si ya se cargó, aparece un aviso de que los precios pueden no estar al día. El aviso usa la misma regla de gracia que el banner del personal (`useAvisoConexion`).
- **QR**: `/panel/qr` (`products.read`) muestra un QR de `<origen>/carta` para imprimir, descargar como imagen o copiar su dirección. El origen se toma del navegador. Al imprimir queda solo la tarjeta, en negro sobre blanco. Usa la dependencia `qrcode`.
