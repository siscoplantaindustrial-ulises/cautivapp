# mesas-y-sesiones

Etapa: 4 · Riesgo: alto

## 1. Objetivo
Que un comensal se una a su mesa con QR y código, y a ninguna otra. Decisión en ADR-003.

## 2. Alcance
- Alta de mesas en el panel (15 en La Cautiva), sector del salón opcional, hoja de QR para imprimir.
- Abrir y cerrar mesa desde el celular del mozo, con cantidad de comensales y reserva asociada opcional.
- Código de 6 dígitos por sesión, visible solo para el personal.
- Pantalla del comensal para ingresar el código; acceso propio por dispositivo.
- Regenerar código; revocar accesos.

## 3. Fuera de alcance
Pedidos, cobros y llamados (otras specs).

## 4. Requisitos funcionales
- RF1. Escanear QR sin sesión abierta lleva a la carta.
- RF2. Con sesión abierta, pide el código y une el dispositivo.
- RF3. El mozo ve dispositivos unidos y puede revocarlos.

## 5. Reglas de negocio
- R1. El QR lleva un identificador aleatorio, nunca el número de mesa.
- R2. Abrir una mesa crea una sesión con un código aleatorio de 6 dígitos, guardado hasheado.
- R3. Unirse exige el identificador de la mesa y el código vigente de su sesión abierta.
- R4. Cinco códigos incorrectos en una sesión bloquean el ingreso 10 minutos y avisan al mozo.
- R5. El acceso es un token aleatorio por dispositivo, guardado hasheado, que solo sirve para esa sesión.
- R6. Regenerar el código invalida el anterior; los accesos ya emitidos siguen salvo que se revoquen.
- R7. Cerrar la mesa revoca todos los accesos.
- R8. Ninguna consulta devuelve datos de una sesión sin un acceso válido de esa sesión o permiso de personal.
- R9. Una mesa no puede tener dos sesiones abiertas.
- R10. Una mesa con saldo pendiente no se cierra sin registrar el motivo.

## 6. Validaciones
Código numérico de 6 dígitos; rate limiting por dispositivo e IP en el ingreso.

## 7. Permisos
`tables.open`, `tables.close`; comensal con acceso válido.

## 8. Estados y transiciones
Mesa: `libre` → `ocupada` → `libre`. Sesión: `abierta` → `cerrada`. Acceso: `activo` → `revocado` o `vencido`.

## 9. Manejo de errores
Código incorrecto: "Código incorrecto, te quedan N intentos". Bloqueada: "Pedile el código al mozo".

## 10. Criterios de aceptación
Reglas con test; probado con dos celulares en dos mesas.

## 11. Escenarios de prueba
- Ingreso desde dos dispositivos a la misma mesa.
- QR de la mesa 3 con código de la mesa 5 → rechazado.
- Acceso de una sesión cerrada → rechazado.
- 5 intentos fallidos → bloqueo y aviso.
- Regenerar código → el viejo falla.
- Acceso de la mesa 3 usado para leer la mesa 5 → no encontrado.

## 12. Dependencias
roles-y-acceso, tenancy, avisos.

## 13. Riesgos conocidos
Comensal que comparte el código con alguien fuera del bar: mitigado con revocación y cierre.

## 14. Decisiones pendientes
Sectores del salón.
