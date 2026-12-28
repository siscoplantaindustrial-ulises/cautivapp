# roles-y-acceso

Etapa: 1 · Riesgo: alto

## 1. Objetivo
Que cada persona vea y haga solo lo que sus permisos habilitan, verificado en el servidor.

## 2. Alcance
- Ingreso con Clerk: Google o código por email.
- Membresías del personal con rol: mozo, encargado, cocina, dueño.
- Roles como conjuntos de permisos granulares (matriz en `docs/arquitectura.md`), editables por el dueño.
- Helper `can(ctx, permiso)` y `require(ctx, permiso)`.
- Wrappers de identidad y permiso (`authQuery`, `authMutation`, `authAction` e `internal*`) que resuelven el usuario y sus permisos efectivos en el servidor antes del handler (ADR-007, E7).
- Alta, edición y desactivación del personal desde el panel.
- Registro de clientes con consentimiento de privacidad (versión y fecha).
- Navegación adaptada al rol.
- Comando de inicialización del primer dueño.

## 3. Fuera de alcance
Acceso de mesa del invitado (mesas-y-sesiones).

## 4. Requisitos funcionales
- RF1. El dueño invita personal por email y le asigna rol.
- RF2. Cada rol ve solo las secciones que su permiso habilita.
- RF3. El cliente puede ver, corregir y pedir la eliminación de sus datos.

## 5. Reglas de negocio
- R1. Toda query y mutation que no sea pública exige un permiso concreto, no un nombre de rol.
- R2. Solo quien tenga `users.manage` crea, edita o desactiva personal.
- R3. Nadie puede darse a sí mismo un permiso que no tiene.
- R4. Debe existir siempre al menos un dueño activo.
- R4b. El rol de sistema `dueno` (`sistema: true`) siempre tiene todos los permisos del catálogo (`PERMISSIONS`), calculados al leer con `rolePermissions`/`effectivePermissions` (`convex/_lib/permissions.ts`) sin importar su lista guardada, que puede quedar vieja cuando se agrega un permiso. Vale para los wrappers, las listas de usuarios con un permiso (`usuariosConPermiso`, `atiendenLlamados`), `users:me` y `roles:list`. Los demás roles conservan exactamente la lista guardada y el dueño los edita. El rol `dueno` sigue sin poder editarse. No se reescriben datos guardados.
- R5. Un usuario desactivado pierde el acceso en su siguiente llamada.
- R6. Registrarse como cliente exige aceptar la política de privacidad vigente.
- R7. Eliminar un cliente anonimiza sus datos personales y conserva pagos y auditoría. Además se borran su fila de `users` y su cuenta de Clerk, salvo que también sea personal (membresía en cualquier estado): en ese caso ambas se conservan.

## 6. Validaciones
Email válido, rol existente, permisos dentro del catálogo.
- Blindaje QA: el nombre visible de un rol es único en el bar sin importar mayúsculas ni espacios, y los nombres de los roles de sistema (p. ej. "Dueño") están reservados: crear o renombrar un rol con un nombre ya usado se rechaza con `CONFLICT`.

## 7. Permisos
`users.manage` para personal; el cliente sobre sus propios datos. `payments.void` (pago-en-mesa) anula un cobro manual de mesa: lo tienen el encargado por defecto y el dueño (rol de sistema); el mozo no. Un rol `encargado` ya guardado no lo recibe solo: el dueño lo agrega editando el rol (R4b: solo `dueno` se sincroniza).

## 8. Estados y transiciones
Membresía: `invitada` → `activa` ↔ `desactivada`.

## 9. Manejo de errores
Sin permiso: mensaje "No tenés permiso para esto" y registro del intento.

## 10. Criterios de aceptación
Reglas con test; probado con un usuario de cada rol.

## 11. Escenarios de prueba
- Mozo llama a una mutation de precios → rechazada.
- Encargado intenta asignarse `users.manage` → rechazado.
- Desactivar al único dueño → rechazado.
- Usuario desactivado con sesión abierta → rechazado en la siguiente acción.
- Cliente pide eliminación → datos anonimizados, pagos intactos.

## 12. Dependencias
Ninguna.

## 13. Riesgos conocidos
Escalamiento de privilegios por edición de roles.

## 14. Decisiones pendientes
- Política de privacidad vigente (R6): los docs no dicen dónde viven el texto ni la versión. Por ahora la versión es la constante `PRIVACY_POLICY_VERSION` en `convex/_lib/privacy.ts` y no hay texto legal en el repo. Pendiente de decidir: ¿dónde se guarda el texto y su versión (por ejemplo en `configuracion`), quién lo redacta y cuándo se pide re-aceptar a clientes ya registrados?
- Eliminación de cliente (R7): resuelta por el dueño (L6): se borran la fila de `users` y la cuenta de Clerk, salvo personal; pagos y auditoría se conservan.
- Cuenta con importes (blindaje-qa S8, "No, cocina no ve plata"): la cuenta de la mesa (`comandas:cuenta`) queda solo para quien tiene `orders.create` (mozo, encargado, dueño). Cocina no la lee.
- Navegación del personal: el selector Panel / Mozo / Cocina (`lib/acceso/areas.ts`) muestra solo las áreas que los permisos dejan abrir y no aparece si hay una sola. El menú del panel agrupa por `NavItem.grupo` y oculta los ítems con `disponible: false`.
