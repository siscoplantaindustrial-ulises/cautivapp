# llamar-mozo

Etapa: 4 · Riesgo: bajo

## 1. Objetivo
Que el comensal llame al mozo con un motivo y sepa que lo vieron.

## 2. Alcance
- Motivos: pedir la cuenta, quiero pedir, necesito algo, otro (con texto corto).
- En Mis mesas, la mesa que llama muestra sus motivos y un botón "Voy" debajo; con aviso y sonido.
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
- R4. Se guarda el tiempo hasta "Voy" (quién y cuándo) para reportes. "Voy" es también la hora de atendido: no hay un "Atendido" aparte.

## 6. Validaciones
Texto de "otro" hasta 80 caracteres (un emoji cuenta 1; el contador del botón cuenta igual); rate limit de 1 llamado cada 30 segundos por acceso.

## 7. Permisos
Comensal con acceso; `calls.attend` para el personal.

## 8. Estados y transiciones
`activo` → `atendido` (por "Voy", que lo cierra); `activo` → `cancelado` (el comensal o el cierre de la mesa). No hay `en_camino`.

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
- ~~La vista del personal es una pestaña Llamados más una marca en cada tarjeta de Mis mesas (L2).~~ Reemplazada en L6 (abajo).
- Cambio del dueño (L6, 25/11/2026): "quitamos la pestaña llamados, agrega un botoncito "voy" abajo de la mesa que llama y con eso lo cubrimos". Respuestas: "Voy lo cierra (queda atendido)"; "Un solo Voy por mesa"; sonido "Sí, con el mismo interruptor". Se quitaron la pestaña y la página Llamados (`/mozo/llamados` ya no existe); el aviso (push) abre Mis mesas.
- Modelo listo para el aparato (L3): una sola entidad `waiterCalls` con `origen` (`pantalla` hoy; `dispositivo` reservado). El botón en pantalla y el aparato son dos entradas al mismo flujo, así que el lado del personal no cambia. En esta feature no hay endpoint HTTP ni registro de dispositivos; el "Punto de entrada para un llamador físico" de §2 y el escenario del secreto inválido (§11) quedan para esa etapa.
- Decisiones de la API (L4, reescritas por L6, `convex/llamados.ts`):
  - Comensal: `llamados:crear`, `llamados:cancelar` y `llamados:propios` con `{qrId, token}`, con la misma guarda que `mesas:cuenta` (la sesión sale del token, nunca del cliente). `propios` devuelve también `atendidoEn` (o `null`).
  - Personal (`calls.attend`): `llamados:voyMesa({ sessionId })` pasa a `atendido` todos los llamados `activo` de esa sesión y guarda quién (`atendidoPor`), cuándo (`atendidoEn`) y `msHastaVoy` (S7). Devuelve `{ atendidos }`. Sin llamados activos no hace nada y devuelve `{ atendidos: 0 }` (dos mozos que tocan a la vez no ven error). Una sesión cerrada se rechaza (`INVALID_TRANSITION`) y una inexistente da `NOT_FOUND`. No toca otras mesas ni llamados cancelados. Se quitaron `llamados:voy`, `llamados:atendido` y `llamados:activos`.
  - Un duplicado (R1) mira solo los `activo`: devuelve el llamado existente (`existente: true`) y no cuenta para el límite. Después de un "Voy" el comensal puede volver a llamar por el mismo motivo.
  - El límite de 1 llamado cada 30 segundos por acceso devuelve `{ok: false, motivo: "muy_seguido", mensaje, esperarMs}`. Cuenta desde el último llamado que el acceso creó, aunque se haya cancelado o atendido.
  - El push es "Llamado de mesa" / "Mesa N · <Motivo>" y abre Mis mesas (`/mozo`). Nunca incluye el texto libre.
  - `salon:mesas` suma `sesion.llamados` (cantidad) y `sesion.llamadosMotivos` (`{motivo, texto}` de los `activo`, el más viejo primero; `texto` solo en "otro"; `pagoId` solo en los llamados de pedido de pago, ver abajo).
- Comensal tras el "Voy" (L6): sigue viendo "El mozo va para tu mesa" hasta 2 minutos después de `atendidoEn` (solo el último llamado atendido) y después se oculta. Los cancelados no se muestran.

- Llamado de pedido de pago (pago-en-mesa T7, S16): cuando un comensal pide pagar con efectivo o tarjeta se crea un llamado `otro` con `pagoId` y texto "Quiere pagar con efectivo: $ X" (o "tarjeta"), con "Voy" como cualquier otro. No lleva `accesoId` (no cuenta para el límite de 30 s), no cuenta para R1 del comensal y se cierra solo al cobrar (`atendido`) o cancelar el pedido (`cancelado`). El push dice "Mesa N · Quiere pagar con efectivo", sin el monto (R5 de avisos).
  - En Mis mesas se lo reconoce por `pagoId` (nunca por el texto): la tarjeta de la mesa lo muestra tal cual, "Quiere pagar con efectivo: $ X", sin el rótulo "Otro:" que llevan los demás llamados "otro", con el mismo botón "Voy" y, para quien atiende, un atajo "Ir a la cuenta" que abre la pestaña Cuenta de esa mesa (`/mozo/mesa/<id>?pestana=cuenta`), donde está el botón "Cobrado" (ver pago-en-mesa).

## 15. Estado de implementación (25/11/2026)
Ver `odd/tasks/llamar-mozo.md`.
- Backend: hecho (T1), ver §14.
- Personal (L6):
  - Sin pestaña Llamados. En Mis mesas, la tarjeta de una mesa con llamados activos lista sus motivos (con el texto si es "Otro") y un solo botón "Voy" debajo, que cierra todos los llamados de esa mesa. El botón solo se ofrece a quien tiene `calls.attend`.
  - Suena cuando aparece un llamado activo nuevo con Mis mesas abierta (un "Voy" no suena). El interruptor de sonido es el mismo de antes (misma clave por dispositivo, beep de cocina), ahora arriba en Mis mesas. El navegador exige un gesto para activarlo.
  - No hay contador en la navegación.
- Comensal (T2): botón en Mi mesa, ver `odd/tasks/llamar-mozo.md`.
- Pendiente:
  - Prueba del dueño en celular: "llamado visible en el celular del mozo en menos de 2 segundos" (§10).
  - Entrada del aparato físico (S9), cuando esté armado.


## 16. Llamador físico (ESP32 + RF 433 MHz)

- Un gateway ESP32 se registra en el panel y autentica cada petición con un bearer secret aleatorio. Solo se almacena SHA-256 del secreto; el original se muestra una sola vez.
- Cada control RF se asocia a una mesa y tiene cuatro códigos completos (A/B/C/D), cada uno asignado a un motivo. Los códigos no se derivan ni se separan en ID/botón.
- El gateway envía el código hexadecimal por HTTPS a `/llamador/evento`; el backend resuelve el mapeo, verifica mesa/sesión abierta y crea `waiterCalls` con `origen: dispositivo`.
- Antirrebote de 1,5 s por botón y deduplicación por motivo activo de la sesión. El flujo de push y el botón «Voy» son los existentes.
- Las credenciales (Wi-Fi, URL y secreto) se cargan en `config.h`, un archivo local ignorado por Git que se crea a partir de `config.example.h`. TLS se valida con el paquete de CA de Mozilla incluido en el ESP32 (`useBuiltinCACertBundle`): no hay que cargar ningún certificado.
- Eliminar gateway (eliminar-entidades S6): "Eliminar" con confirmación junto a "Desactivar" (`llamadores:eliminarDispositivo`, `settings.manage`, auditoría `waiterDevices.delete`). Es un borrado duro: la fila desaparece del panel y el gateway recibe 401 como si nunca hubiera existido; volver a usarlo exige registrarlo de nuevo y cargar el secreto nuevo. Al eliminar una mesa se borran también sus controles y botones (`salon:eliminarMesa`).

### Emparejamiento rápido de controles
- Panel → Salón → Llamador físico → Agregar control: nombre, mesa y **Emparejar**. El panel guía A → B → C → D y muestra cada código al llegar; con los cuatro, el admin ajusta motivos (por defecto A `pedir_cuenta`, B `quiero_pedir`, C `necesito_algo`, D `otro`) y guarda. La carga manual de códigos sigue disponible. Editar un control permite **Volver a emparejar**.
- Solo `settings.manage` puede iniciar, ver o cancelar un emparejamiento. Ventana de 2 minutos; luego expira (el panel cuenta hacia atrás y ofrece **Reintentar**). Hay uno activo a la vez: iniciar otro cancela el anterior; cerrar la vista lo cancela (mejor esfuerzo).
- Solo captura códigos de `POST /llamador/evento` de un gateway autenticado y activo (responde 2xx al ESP32). El mismo código dos veces no ocupa dos letras.
- Un código que ya es de **otro** control no se captura: el panel avisa "Ese botón ya es del control X" y el evento sigue el flujo normal de llamado de su mesa. Al re-emparejar, los códigos del propio control sí se capturan.
- Fuera de un emparejamiento activo, el endpoint se comporta como siempre (404 `unknown_code`, etc.). El firmware no cambia.
