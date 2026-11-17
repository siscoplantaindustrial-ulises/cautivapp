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
- R1. Precios en centavos enteros, mayores a cero.
- R2. El aumento masivo redondea a la unidad configurada del tenant (por defecto $10).
- R3. Todo cambio de precio queda en auditoría.
- R4. Un producto con ventas no se borra: se desactiva.
- R5. Cambiar la carta no modifica ítems de pedidos existentes.
- R6. "Agotado" vence solo al cierre del día del tenant, salvo que se elija "hasta nuevo aviso".

## 6. Validaciones
Nombre requerido; mínimo ≤ máximo en grupos; precio adicional ≥ 0; imagen jpg/png/webp hasta 5 MB.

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
- Desactivar un producto con ventas; intentar borrarlo.
- Cocina marca agotado; al día siguiente vuelve a estar disponible.

## 12. Dependencias
roles-y-acceso, auditoria.

## 13. Riesgos conocidos
Error de tipeo en un aumento masivo: mitigado con vista previa y auditoría.

## 14. Decisiones pendientes
Sectores de producción reales (por defecto: cocina y barra).
