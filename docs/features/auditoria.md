# auditoria

Etapa: 1 · Riesgo: alto

## 1. Objetivo
Que toda operación sensible quede registrada y no pueda alterarse.

## 2. Alcance
- Tabla `auditLog` de solo inserción.
- Helper `audit(ctx, {accion, entidad, id, antes, despues, motivo, autorizadoPor})`.
- Pantalla de auditoría en el panel con filtros por fecha, usuario, acción y entidad.

## 3. Fuera de alcance
Exportación a sistemas externos.

## 4. Requisitos funcionales
- RF1. Las features registran: cambios de precio, descuentos, anulaciones, devoluciones, ajustes de caja, puntos y stock, cambios de permisos y configuración, aperturas y cierres de caja y mesa.
- RF2. El dueño consulta el registro con filtros.

## 5. Reglas de negocio
- R1. No existe mutation para editar ni borrar registros de auditoría.
- R2. El registro se escribe en la misma transacción que la acción auditada.
- R3. Las acciones que la spec marca con motivo obligatorio fallan sin motivo.

## 6. Validaciones
Acción y entidad dentro de un catálogo cerrado.

## 7. Permisos
`audit.read` para consultar. Escritura solo interna.

## 8. Estados y transiciones
No aplica.

## 9. Manejo de errores
Si falla la escritura de auditoría, falla la acción completa.

## 10. Criterios de aceptación
Reglas con test; la pantalla lista y filtra.

## 11. Escenarios de prueba
- Acción auditada que falla después de auditar → ni acción ni registro (transacción).
- Intento de llamar a una mutation de borrado → no existe.

## 12. Dependencias
roles-y-acceso.

## 13. Riesgos conocidos
Crecimiento de la tabla: paginar siempre.

## 14. Decisiones pendientes
Ninguna.
