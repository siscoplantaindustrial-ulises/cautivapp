# llamar-mozo

Etapa: 4 · Riesgo: bajo

## 1. Objetivo
Que el comensal llame al mozo con un motivo y sepa que lo vieron.

## 2. Alcance
- Motivos: pedir la cuenta, quiero pedir, necesito algo, otro (con texto corto).
- Pantalla Llamados del mozo con aviso y sonido; respuesta "Voy" y "Atendido".
- Punto de entrada para un llamador físico (ESP32) que crea llamados con un secreto por dispositivo.

## 3. Fuera de alcance
Asignación de mesas por mozo.

## 4. Requisitos funcionales
- RF1. Crear y cancelar llamados desde Mi mesa.
- RF2. El comensal ve el estado del llamado.

## 5. Reglas de negocio
- R1. Un solo llamado activo por mesa y motivo.
- R2. Solo con acceso válido de la sesión, o desde un llamador físico registrado.
- R3. Cerrar la mesa cancela sus llamados activos.
- R4. Se guarda el tiempo hasta "Voy" y hasta "Atendido" para reportes.

## 6. Validaciones
Texto de "otro" hasta 80 caracteres; rate limit de 1 llamado cada 30 segundos por acceso.

## 7. Permisos
Comensal con acceso; `calls.attend` para el personal.

## 8. Estados y transiciones
`activo` → `en_camino` → `atendido`; `activo` → `cancelado`.

## 9. Manejo de errores
Llamado duplicado: se muestra el existente.

## 10. Criterios de aceptación
Reglas con test; llamado visible en el celular del mozo en menos de 2 segundos.

## 11. Escenarios de prueba
- Dos llamados "pedir la cuenta" seguidos → uno.
- Llamador físico con secreto inválido → rechazado.

## 12. Dependencias
mesas-y-sesiones, avisos.

## 13. Riesgos conocidos
Ninguno relevante.

## 14. Decisiones pendientes
Resueltas (25/11/2026):
- El dueño está armando un aparato físico para esto. El botón en pantalla es temporal: cuando el aparato esté listo se conecta a esta app y reemplaza al botón (L1).
- El aparato manda "varios botones con motivo": son los mismos motivos de §2, sin texto libre. La entrada del aparato queda "más adelante, con el aparato armado" (L2).
- El aviso (push y sonido) va "a todos los que atienden llamados": cada miembro con `calls.attend`. El primero que toca "Voy" lo toma (L2).
- La vista del personal es una pestaña Llamados más una marca en cada tarjeta de Mis mesas (L2).
- Modelo listo para el aparato (L3): una sola entidad `waiterCalls` con `origen` (`pantalla` hoy; `dispositivo` reservado). El botón en pantalla y el aparato son dos entradas al mismo flujo, así que el lado del personal no cambia. En esta feature no hay endpoint HTTP ni registro de dispositivos; el "Punto de entrada para un llamador físico" de §2 y el escenario del secreto inválido (§11) quedan para esa etapa.
- Decisiones de la API (L4, `convex/llamados.ts`):
  - Comensal: `llamados:crear`, `llamados:cancelar` y `llamados:propios` con `{qrId, token}`, con la misma guarda que `mesas:cuenta` (la sesión sale del token, nunca del cliente).
  - Personal (`calls.attend`): `llamados:activos`, `llamados:voy` y `llamados:atendido`.
  - Un duplicado (R1) devuelve el llamado existente (`existente: true`) y no cuenta para el límite.
  - El límite de 1 llamado cada 30 segundos por acceso devuelve `{ok: false, motivo: "muy_seguido", mensaje, esperarMs}`. Cuenta desde el último llamado que el acceso creó, aunque se haya cancelado.
  - Un segundo "Voy" falla con `INVALID_TRANSITION`: gana el primero. La pantalla muestra "Otro mozo ya va" y la lista en vivo lo muestra en camino.
  - "Atendido" solo desde `en_camino` (§8): un llamado `activo` se responde primero con "Voy".
  - El push es "Llamado de mesa" / "Mesa N · <Motivo>" y lleva a `/mozo/llamados`. Nunca incluye el texto libre.
  - `salon:mesas` suma `sesion.llamados` y `sesion.llamadosSinVoy` por mesa.

## 15. Estado de implementación (25/11/2026)
Ver `odd/tasks/llamar-mozo.md`.
- Backend: hecho (T1), ver §14.
- Personal (T3):
  - `/mozo/llamados` lista los llamados activos de todas las mesas, el más viejo primero: mesa, motivo (con el texto si es "otro"), hace cuánto y estado. "Voy" aparece en los `activo` y "Atendido" en los `en_camino`, con quién va.
  - Suena cuando aparece un llamado nuevo con la pantalla abierta. El sonido se activa con un botón (el navegador exige un gesto) y se recuerda por dispositivo. Reusa el beep de cocina.
  - Mis mesas marca las mesas con llamados; la marca late mientras nadie dijo "Voy" y lleva a `/mozo/llamados`.
  - No hay contador en la navegación: los contadores en vivo son solo del panel.
- Comensal (T2): botón en Mi mesa, ver `odd/tasks/llamar-mozo.md`.
- Pendiente:
  - Prueba del dueño en celular: "llamado visible en el celular del mozo en menos de 2 segundos" (§10).
  - Entrada del aparato físico (S9), cuando esté armado.
