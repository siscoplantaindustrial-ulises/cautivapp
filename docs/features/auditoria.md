# auditoria

Etapa: 1 · Riesgo: alto

## 1. Objetivo
Que toda operación sensible quede registrada y no pueda alterarse.

## 2. Alcance
- Tabla `auditLog` de solo inserción.
- Los descuentos registran `discounts.apply`, `discounts.void`, `discounts.approve` y `discounts.reject`, y los límites por rol `configuracion.discountLimits` (descuentos-puntuales).
- Los cobros de mesa registran `payments.register` y su anulación `payments.void`, siempre con motivo (pago-en-mesa).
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
- Blindaje QA: también se auditan la configuración de take away (`configuracion.takeAway`), su pausa (`configuracion.takeAwayPausa`), la franja y cierre de viandas (`configuracion.viandas`) y el cambio de precio de un plato de vianda (`viandas.priceChange`, entidad `viandaPlatos`), con `antes` y `despues`.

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

## 15. Implementación (backend)
- Tabla `auditLog`: `userId` opcional (acciones de sistema/CLI), `accion`, `entidad`, `entidadId`, `antes`, `despues`, `motivo` y `autorizadoPor` opcionales, `fecha` (hora del servidor, ms). Sin `tenantId` (ADR-008). Índices `by_fecha`, `by_user`, `by_accion` y `by_entidad`, todos terminan en `fecha`, así cada filtro se combina con el rango de fechas y pagina.
- Catálogo cerrado en `convex/_lib/auditCatalog.ts`: cada acción declara su entidad y si `motivo` es obligatorio. Hoy ninguna acción lo exige (la spec no marca ninguna); el mecanismo (R3) se prueba con un catálogo de test.
- `audit(ctx, {accion, entidad, id, antes, despues, motivo, autorizadoPor})` en `convex/_lib/audit.ts`: solo acepta contexto de mutation, toma el actor de `ctx.user` (nunca de un argumento), valida el catálogo y el motivo (`INVALID_INPUT`) y guarda `antes`/`despues` como valores simples sin claves tipo token o secreto.
- Consulta: `audit:list` (`audit.read`), paginada, filtros `desde`, `hasta`, `userId`, `accion`, `entidad`; devuelve el nombre del actor.
- Los rechazos por permiso no se auditan (ver ADR-007, Consecuencias): una mutation que falla revierte el registro; quedan en el log `access_denied`.
- Los emails de las personas invitadas quedan en `antes`/`despues` del registro: es el costo aceptado para poder identificar a quién se invitó.
- Las combinaciones de filtros sin índice propio pueden devolver páginas cortas (la paginación sigue siendo correcta); los índices compuestos quedan como optimización futura.
- Un test recorre el código de todos los módulos desplegables y falla si algo distinto del `insert` del helper escribe en `auditLog`.
- carta-admin agrega al catálogo `products.priceChange` (entidad `products`) y `modifierOptions.priceChange` (entidad `modifierOptions`): una fila por cada cambio de precio, con `antes`/`despues` (`precio` o `precioAdicional`); el aumento masivo escribe una por producto con `motivo` "Aumento masivo de N %".
