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
- RF1. Escanear el QR de una mesa libre la abre y une el dispositivo (29/12/2026; antes llevaba a la carta).
- RF2. Con sesión abierta, pide el código y une el dispositivo.
- RF3. El mozo ve dispositivos unidos y puede revocarlos.
- RF4. Con la mesa abierta, el mozo puede cambiar la cantidad de comensales (pago-por-items S12).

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
- R10. Una mesa con saldo pendiente no se cierra sin registrar el motivo. El saldo es el de la cuenta de la sesión (cuenta-en-vivo): el motivo se pide solo si es mayor que 0 después de anular los ítems sin preparar que el cierre anula (S7), así que una mesa cuyo único saldo son ítems sin preparar también se cierra sin motivo, y una mesa cobrada por completo se cierra sin motivo.
- R14. Los comensales son opcionales (29/12/2026): una mesa abierta por QR, o por el mozo sin indicarlos, no los tiene. Sin ellos, los nombres y las partes iguales solo tienen su propio máximo (30). `mesas:abrir` sobre una sesión sin `abiertaPor` la toma en lugar de rechazarla, y nunca deja menos comensales que nombres o partes ya cargados.
- R15. Clave de la mesa (29/12/2026): con consumo (un ítem sin anular), `mesas:solicitar` pide la clave a un celular que nunca estuvo en la sesión. 5 caracteres alfanuméricos sin 0, 1, I, L ni O; no distingue mayúsculas ni espacios. La ven los comensales adentro (`mesas:sesion`) y el personal con `tables.open` (`mesas:clave`), solo mientras se pide. 30 errores en 10 minutos bloquean los ingresos nuevos de esa sesión. `mesas:revocar` la cambia y cerrar la borra. No va a la auditoría.
- R11. Cambiar los comensales (`mesas:cambiarComensales`, con `tables.open` como abrir): un entero de 1 a 50, solo con la mesa abierta, queda auditado como la apertura (`tables.open`, con el estado anterior). No se puede bajar por debajo de las partes ya fijadas ni de los nombres cargados (CONFLICT, no cambia nada). Los comensales limitan las partes iguales y los nombres de la mesa (pago-en-mesa R2, pago-por-items R7); subirlos sube esos límites.
- R12. Referencia opcional de la mesa (`referencia` en la sesión, hasta 40 caracteres, recortada; en blanco = sin referencia): sirve para ubicar la mesa además del número (por ej. el nombre de quien está sentado). Se carga al abrir (`mesas:abrir`) y se cambia o quita con la mesa abierta (`mesas:cambiarReferencia`, con `tables.open`, auditada como `tables.open` con el estado anterior). Se ve en Mis mesas, en el detalle y en la pantalla de la mesa. Es de la sesión: al cerrar la mesa se va con ella.
- R13. Al cerrar la mesa no queda nada a la vista de quienes estuvieron. Los celulares dejan de ver la cuenta, los pagos y los recibos, y olvidan lo que guardaban de la mesa. En la base, los nombres pasan a "Persona N" y se borran la referencia y el texto libre de los llamados (`borrarDatosDeSesion`). Los pedidos, pagos y recibos se conservan para la contabilidad del bar, las devoluciones y Mercado Pago, sin esos nombres. La auditoría no se modifica: conserva la referencia si se cargó.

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
roles-y-acceso, avisos.

## 13. Riesgos conocidos
Comensal que comparte el código con alguien fuera del bar: mitigado con revocación y cierre.

## 14. Decisiones pendientes
Resueltas (24/11/2026):
- Sectores del salón: es una lista que se administra en el panel. Cada mesa elige uno opcional.
- Ingreso sin código (enmienda de ADR-003): el código de 6 dígitos se eliminó. El comensal escanea el QR impreso y pide ingreso, y cualquier mozo con `tables.open` lo acepta o lo rechaza. El mozo que abrió la mesa recibe un push, como máximo uno por minuto por mesa. Reemplaza R2 (código), R3 (código vigente), R4 (bloqueo por códigos) y R6 (regenerar).
- Ingreso directo (28/12/2026, enmienda de ADR-003; reemplaza los pedidos de ingreso): escanear el QR de una mesa abierta da acceso en el momento, sin aprobación ni aviso al mozo. Un acceso activo por dispositivo y hasta 50 por sesión. "Revocar" deja afuera a ese dispositivo hasta "Permitir de nuevo" (`mesas:permitir`) o la próxima apertura.
- Apertura al escanear (29/12/2026, enmienda de ADR-003): el QR de una mesa libre abre la sesión, sin esperar al mozo ni a la cantidad de comensales (R14).
- Límites (hasta el 28/12/2026): un pedido pendiente por dispositivo y sesión, 10 pendientes por sesión y vencimiento a los 10 minutos. El límite por IP queda pendiente, porque Convex no ve la IP del cliente.

## 15. Estado de implementación (24/11/2026)
Ver `odd/tasks/mesas-y-sesiones.md`.
- Panel → Salón (vistas Mesas, Sectores, Hoja de QR y Equipos; tocar una mesa o un sector abre su panel de edición):
  - alta y edición de sectores y mesas, con `settings.manage`;
  - "Eliminar" (con confirmación) junto a "Desactivar" en sectores y mesas (eliminar-entidades S5, S6): `salon:eliminarSector` y `salon:eliminarMesa`, borrado lógico (`eliminada`/`eliminadaEn`/`eliminadaPor`) con auditoría `salonSectors.delete` y `tables.delete`. La mesa tiene la misma guarda que desactivar (CONFLICT si está abierta) y se llevan sus controles del llamador; el sector es CONFLICT si una mesa viva lo usa. Lo eliminado desaparece de listas, selectores, QR (`mesas:porQr` devuelve null, `solicitar` NOT_FOUND) y llamador, no se puede editar ni eliminar de nuevo (NOT_FOUND), deja libre su número o nombre, y el historial de sesiones y llamados se conserva;
  - listado para quien tiene `tables.open`;
  - hoja de QR para imprimir (`/m/<qrId>`).
- Mozo → Mis mesas:
  - abrir con o sin cantidad de comensales, y cambiarla con la mesa abierta (control con botones grandes en la pantalla de la mesa; muestra el mensaje del servidor si no se puede bajar);
  - ver los dispositivos, revocarlos y permitirlos de nuevo;
  - cerrar la mesa, con motivo si tiene saldo pendiente (R10).
- Comensal:
  - el QR entra solo y pasa a `/mesa`; si la mesa estaba libre, la abre;
  - cada dispositivo tiene su propio acceso;
  - `/mesa` muestra la mesa unida.
- Pendiente:
  - la reserva asociada: hecha con reservas (`tableSessions.reservaId`; `mesas:abrir` acepta `reservaId` opcional y `reservasMesa:delDia|asociar|desasociar`; ver `docs/features/reservas.md`);
  - el límite por IP;
  - los pedidos de la mesa (comandas-mozo) y la cuenta (cuenta-en-vivo).
- Cierre con ítems sin preparar (blindaje-qa S7, K1/M4/M5): al cerrar, `mesas:cerrar` anula todos los ítems `pendiente` o `en_preparacion` de la sesión con motivo "mesa cerrada", por el mismo camino que una anulación manual (`orders.anularItemVivo`: totales, usos de promo, aviso a cocina y auditoría `orderItems.void`). Los ítems ya pagados no se anulan (hace falta devolución). La cola de cocina y "Listos para entregar" no muestran pedidos de sesiones cerradas, y `prepararItem`, `todoListo`, `empezarTodo`, `entregarItem` y `atenderPedido` los rechazan. Un motivo de cierre de más de 500 caracteres se rechaza con "El motivo no puede superar los 500 caracteres." (el campo limita a 500). "Cerrar mesa" siempre pide confirmación e informa cuántos ítems sin preparar se anularán; si hay saldo sigue pidiendo el motivo.
