# carta-admin

Etapa: 2 · Riesgo: medio

## 1. Objetivo
Que el dueño cargue y mantenga la carta completa desde la PC.

## 2. Alcance
- Categorías con orden.
- Productos: nombre, descripción, precio, categoría, etiquetas (sin TACC, vegetariano, clásico de la casa), sectores de producción, foto opcional, modelo 3D opcional (solo campo), activo.
- Grupos de variantes con mínimo y máximo, opciones con precio adicional.
- Agotado en el día y vuelta a disponible.
- Aumento por porcentaje sobre una categoría o toda la carta, con vista previa.
- Subida de fotos a Convex File Storage.

## 3. Fuera de alcance
Stock por unidades (stock). Recetas.

## 4. Requisitos funcionales
- RF1. CRUD de categorías, productos, grupos y opciones.
- RF2. Reordenar categorías y productos.
- RF3. Aumento masivo con vista previa de antes y después.

## 5. Reglas de negocio
- R1. Precios en centavos enteros. Un plato de la carta puede valer 0 (sin cargo); un aumento masivo no lo cambia ni puede llevar a 0 un plato con precio.
- R2. El aumento masivo redondea a la unidad configurada del bar (por defecto $10).
- R3. Todo cambio de precio queda en auditoría.
- R4. Un producto con ventas no se borra de verdad: "Borrar" lo elimina lógicamente (`eliminada`/`eliminadaEn`/`eliminadaPor`, como las promos) y conserva la fila, sus grupos, opciones y foto para que los pedidos pasados lo sigan mostrando. Sin ventas se borra de verdad. En ambos casos queda un registro de auditoría `products.delete`. Un producto eliminado desaparece de listas, carta pública, venta rápida, aumento masivo y selectores de promo, no se puede vender y responde `NOT_FOUND` al editarlo o borrarlo otra vez. (eliminar-entidades S5/S6; antes se desactivaba.)
- R5. Cambiar la carta no modifica ítems de pedidos existentes.
- R6. "Agotado" vence solo al cierre del día del bar, salvo que se elija "hasta nuevo aviso".

## 6. Validaciones
Nombre requerido; mínimo ≤ máximo en grupos; precio adicional ≥ 0; imagen jpg/png/webp hasta 5 MB.
- Blindaje QA: eliminar un producto o una categoría que alguna promo no eliminada usa se rechaza con `CONFLICT` y un mensaje que nombra la promo (evita referencias fantasma).

## 7. Permisos
`products.write` para editar; `products.availability` para agotado.

## 8. Estados y transiciones
Producto: `activo` ↔ `inactivo`; disponibilidad: `disponible` ↔ `agotado`.

## 9. Manejo de errores
Conflicto de edición simultánea: gana la última, con aviso.

## 10. Criterios de aceptación
Reglas con test; carta real de La Cautiva cargada en staging.

## 11. Escenarios de prueba
- Aumento del 12 % sobre una categoría con redondeo.
- Desactivar un producto con ventas; borrarlo (queda eliminado lógicamente y el historial lo sigue mostrando).
- Cocina marca agotado; al día siguiente vuelve a estar disponible.

## 12. Dependencias
roles-y-acceso, auditoria.

## 13. Riesgos conocidos
Error de tipeo en un aumento masivo: mitigado con vista previa y auditoría.

## 14. Decisiones pendientes
Sectores de producción reales (por defecto: cocina y barra).

## 15. Implementación (backend)
- **R5 (pedidos-core)**: pedidos-core guarda en cada ítem un snapshot (nombre, descripción, variantes, precio unitario), nunca una referencia viva al producto: así cambiar la carta (precio, nombre, borrado de grupos u opciones) no modifica ítems de pedidos existentes. Este módulo no escribe ítems.
- **R4 (ventas)**: `convex/_lib/ventas.ts` expone `productoTieneVentas(ctx, productId)`, la única pregunta de carta-admin sobre ventas. Busca en `orderItems` por producto (índice `by_product`): hay ventas si existe cualquier ítem, anulado o no. Con ventas, `products:eliminar` lo elimina lógicamente (el `CONFLICT` queda solo para el producto de una promo viva); desactivar sigue disponible con `products:setActivo`. En los tests se puede forzar la respuesta con `setVentasOverrideForTest`.
- **Tablas**: `configuracion` (fila única: `zonaHoraria`, `moneda`, `redondeoCentavos`, `cierreDia`), `productionSectors`, `categories`, `products`, `modifierGroups`, `modifierOptions`, sin `tenantId`. `getConfiguracion` devuelve la fila o los valores por defecto (America/Argentina/Buenos_Aires, ARS, 1000 centavos, "04:00"). No hay pantalla ni mutation de configuración todavía.
- **Sectores**: cocina, parrilla y barra, sembrados sin duplicar por `bootstrapOwner` y por `sectores:asegurar` (`products.write`) para un bar ya inicializado. Los productos referencian los ids (`sectores:listar`).
- **Versión (S14)**: cada categoría, producto, grupo y opción tiene `version` (empieza en 1, +1 por `actualizar*`). Las `actualizar*` reciben `versionVista`; si no coincide con la guardada, igual gana la última y responde `{ sobrescribio: true, version }`. Reordenar, activar/desactivar y disponibilidad no cambian `version`.
- **Disponibilidad (S5, R6)**: `agotadoHasta` vacío = disponible; un instante = agotado hasta ahí; `SIN_VENCIMIENTO` (`Number.MAX_SAFE_INTEGER`) = "hasta nuevo aviso". "Agotado" vence en el próximo `cierreDia` en la zona horaria del bar, estrictamente posterior a ahora (a las 04:00 exactas vence a las 04:00 del día siguiente). `estaDisponible` lo resuelve al leer, sin tareas programadas. `marcarAgotado`/`marcarDisponible` (`products.availability`) son idempotentes.
- **Aumento masivo (S6, R2, S9)**: `aumento:vistaPreviaAumento` y `aumento:aplicarAumento` (`products.write`) reciben solo `porcentaje` (distinto de 0, entre -90 y 100, hasta 2 decimales) y `categoryId` opcional; el servidor calcula siempre desde los precios guardados. Alcanza los precios de **productos** (activos o no) de la categoría o de toda la carta; **no** los adicionales de las opciones. Redondeo al múltiplo de `redondeoCentavos` más cercano, empate hacia arriba (aritmética entera). Si algún producto quedara en 0 o menos, se rechaza todo con `INVALID_INPUT`. Se aplica en una sola transacción: cada producto cuyo precio cambia se audita (`products.priceChange`, `antes`/`despues` con `precio`, `motivo` "Aumento masivo de N %"); los que no cambian al redondear no se escriben.
- **Auditoría (R3, S9)**: todo cambio de precio escribe una fila en la misma transacción: `products.priceChange` (edición de producto y aumento masivo) y `modifierOptions.priceChange` (cambio de un adicional). Crear un producto u opción no audita (no hay precio anterior).
- **Fotos (S7)**: `fotos:generarUrlSubida` y `fotos:asignarFoto` (action, `products.write`). Flujo: el navegador revisa el original (jpg/png/webp, hasta 5 MB), lo achica a un máximo de 1280 px en el lado más largo (sin agrandar) y lo re-codifica como WebP calidad 0.8 (JPEG si el navegador no sabe codificar WebP); si sigue pesando más de 1 MB reintenta con calidad 0.6 y 0.4. Si el original ya entra en medidas y peso y re-codificar no lo achica, se sube tal cual. Si no se puede procesar la imagen, se muestra `carta.foto.noProcesada` y no se sube nada. El servidor valida el archivo guardado con los metadatos de `_storage`: `image/jpeg`, `image/png` o `image/webp`, hasta 1 MB. Si no cumple, `INVALID_INPUT` y se borra el archivo subido (solo si se subió hace menos de 10 minutos y ningún producto lo usa, para no borrar archivos ajenos). Al reemplazar la foto o borrar el producto se borra el archivo anterior.
- **Validaciones**: nombre requerido (recortado, hasta 100 caracteres); precio entero en centavos > 0 y hasta 10.000.000.000; adicional entero ≥ 0; mínimo ≥ 0, máximo ≥ 1 y mínimo ≤ máximo; etiquetas solo `sin TACC`, `vegetariano`, `clásico de la casa`; los sectores deben existir. Un producto nuevo no se guarda sin sector (`INVALID_INPUT`, "Elegí en qué sector se prepara el plato."; el formulario del panel lo avisa antes de enviar). Al editar un producto que ya tiene sector tampoco se puede dejar sin ninguno; los productos viejos sin sector no se tocan, siguen pudiendo editarse y la carta del panel los marca con "⚠ Sin sector" (hoy sus ítems llegan a la pantalla de barra por `SECTOR_POR_DEFECTO`, regla sin cambios).
- **Borrados**: una categoría con algún producto vivo no se borra (`CONFLICT`); sin productos se borra de verdad; si solo tiene productos eliminados lógicamente, se elimina lógicamente (`categories.delete` en la auditoría) y deja de verse en todos lados. Borrar un producto sin ventas borra sus grupos, opciones y foto (con ventas los conserva); borrar un grupo borra sus opciones. `getOrNotFound` trata una fila eliminada como inexistente.
- Fuera de este módulo: lectura pública de la carta para el comensal (carta-publica) y la pantalla `/panel/carta`.

## 16. Pantalla del panel
`/panel/carta` muestra por plato solo foto, nombre, precio y disponibilidad (se cambia desde ahí). Tocar la fila abre el panel lateral con «Datos» y «Variantes»; ocultar y borrar están al final de «Datos». Las acciones de la categoría están en el menú «Categoría» y las flechas de orden aparecen con «Cambiar orden». La búsqueda recorre toda la carta.

## 17. Media porción

Cada plato tiene una casilla opcional "Se puede pedir media porción" (`products.mediaPorcion`). La media cuesta la mitad del precio total, adicionales incluidos (`precioMedia`), y el ítem queda como "… (media porción)" en cocina, cuenta y recibo. La pide el mozo en la comanda y el cliente en take away; venta rápida no la tiene. Las promos por porcentaje se le aplican; las de monto fijo y el 2x1, no.

En la lista, el interruptor de cada plato alterna disponible / agotado por hoy; "Hasta nuevo aviso" está en el menú **▾** de al lado. El precio se cambia tocándolo en la fila (`products:actualizar`, con auditoría y aviso de edición simultánea como en el editor).
