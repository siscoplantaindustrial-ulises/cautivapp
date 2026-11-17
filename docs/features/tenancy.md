# tenancy

> **Descartada (17/11/2026).** Esta spec ya no se implementa: ADR-008 pasó a un bar por repo y quitó el tenant de los datos. El trabajo hecho quedó archivado en el tag `archive/tenancy`. El cuerpo se conserva solo como historial; la identidad y los permisos los define `roles-y-acceso`.

Etapa: 1 · Riesgo: alto

## 1. Objetivo
Que ningún dato de un establecimiento pueda leerse ni modificarse desde otro.

## 2. Alcance
- Tabla `tenants` con configuración y módulos habilitados.
- Wrappers `tenantQuery`, `tenantMutation`, `tenantAction` e `internal` equivalentes que resuelven tenant e identidad antes del handler.
- Resolución de tenant: membresía del usuario autenticado, acceso de mesa del invitado, o dominio/slug público para páginas sin sesión (carta).
- Helper para validar que registros relacionados son del mismo tenant.
- Fixture de tests con dos tenants.
- Comando de alta de tenant (CLI interno), sin interfaz.

## 3. Fuera de alcance
Panel global de establecimientos. Suscripciones.

## 4. Requisitos funcionales
- RF1. Toda función de negocio recibe el tenant ya resuelto por el wrapper.
- RF2. Las páginas públicas resuelven el tenant por el host o el slug configurado.

## 5. Reglas de negocio
- R1. El tenant nunca se toma de un argumento enviado por el cliente.
- R2. Toda tabla de negocio tiene `tenantId` y sus índices empiezan por él.
- R3. Una relación entre registros de tenants distintos es rechazada.
- R4. Tareas programadas y webhooks resuelven el tenant desde el registro que procesan.
- R5. Un usuario puede tener membresía en más de un tenant; opera en uno a la vez, elegido y validado en el servidor.

## 6. Validaciones
Lint/test que falla si una función exportada de negocio no usa un wrapper de tenancy.

## 7. Permisos
Alta de tenant: solo desde CLI interno.

## 8. Estados y transiciones
Tenant: `activo` → `suspendido` → `activo`. Suspendido: solo lectura para el dueño, nada público.

## 9. Manejo de errores
Acceso cruzado responde como "no encontrado", sin revelar que el registro existe.

## 10. Criterios de aceptación
- Las reglas R1 a R5 tienen test.
- Ninguna función de negocio sin wrapper.

## 11. Escenarios de prueba
- Usuario del tenant A pide un pedido del tenant B por id → no encontrado.
- Mutación que intenta asociar un producto de B a un pedido de A → rechazada.
- Webhook con referencia de un pago de A procesado en contexto de A únicamente.
- Usuario con membresía en A y B no ve datos de B mientras opera en A.

## 12. Dependencias
project-scaffold.

## 13. Riesgos conocidos
Olvidar el wrapper en una función nueva. Mitigado con el chequeo automático.

## 14. Decisiones pendientes
Ninguna.
