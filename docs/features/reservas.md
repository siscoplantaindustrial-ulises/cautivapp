# reservas

Etapa: 5 · Riesgo: medio

## 1. Objetivo
Que los clientes reserven mesa y el bar administre cupos sin sobrevender.

## 2. Alcance
- Formulario: fecha, franja, personas, nombre, teléfono, observaciones.
- Franjas fijas por día de la semana (por ejemplo 20:00, 21:30, 23:00), cada una con su cupo en personas (por ejemplo 40), configurables.
- Confirmación siempre automática si hay cupo.
- Recordatorio el día de la reserva, por push, si el cliente lo aceptó.
- Agenda en el panel; asociar la reserva al abrir la mesa.
- Beneficio del anfitrión en grupos de 5 o más (R6 de descuentos-puntuales).

## 3. Fuera de alcance
Seña o pago anticipado. Venta de entradas para shows.

## 4. Requisitos funcionales
- RF1. Reservar, ver y cancelar con un enlace propio.
- RF2. El panel marca llegada o no presentada, cancela y carga reservas que llegan por teléfono. Confirmar y rechazar existen como estados, pero ningún flujo los usa: la confirmación es automática, así que el panel no tiene esos botones.

## 5. Reglas de negocio
- R1. Una reserva confirmada ocupa cupo; cancelarla lo libera. Ocupan cupo `pendiente`, `confirmada` y `finalizada` (el grupo que ya llegó sigue ocupando).
- R2. Dos reservas simultáneas nunca superan el cupo de la franja.
- R3. El beneficio del anfitrión requiere una reserva asociada a la sesión (ver descuentos-puntuales).
  - Hecho. El anfitrión es quien reservó: el mozo confirma 5 o más presentes y marca los ítems del anfitrión; quedan bonificados al 100 %, sin tope, también en noches de show, una vez por sesión.
- R4. Una reserva no presentada pasada la tolerancia queda como `no_presentada` y libera cupo. Es automático: a la hora de la franja más 15 minutos.
- R5. Cada franja tiene su propio cupo; una reserva ocupa solo el de su franja. Cambiar el cupo no toca reservas ya hechas.
- R6. Máximo 2 reservas activas por teléfono (`confirmada` cuya franja no empezó). El mismo número escrito distinto cuenta una vez. La reserva telefónica del encargado omite este límite, nunca el cupo.
- R7. Se puede cancelar con el enlace hasta la hora de la franja.
- R8. Fechas y horas se leen en la zona horaria del bar. Un día de la semana sin franjas configuradas no recibe reservas (por defecto no hay ninguna).

## 6. Validaciones
Personas 1–40; fecha desde hoy hasta hoy + ventana configurada (por defecto 30 días), con la franja existente y todavía no empezada; teléfono válido (normalizado como take away); observaciones hasta 300 caracteres.

Ajustes del bar: cupo 1–1000 por franja; tolerancia 1–240 minutos; ventana 1–365 días; límite por teléfono 1–20.

## 7. Permisos
Público para reservar, ver y cancelar con el enlace; `reservations.manage` para el panel. Abrir la mesa y asociar la reserva: `tables.open` (el teléfono solo se ve con `reservations.manage`, nunca el token). Beneficio del anfitrión: `discounts.apply`.

## 8. Estados y transiciones
`pendiente` → `confirmada` | `rechazada`; `confirmada` → `cancelada` | `finalizada` | `no_presentada`; `pendiente` → `cancelada`.

Hoy toda reserva nace `confirmada`. `pendiente` y `rechazada` quedan en el modelo pero ningún flujo las crea.
- `finalizada` ("Llegó" en el panel): marcar llegada, o asociar la reserva a una mesa.
- `no_presentada`: sola a franja + tolerancia; a mano desde el panel solo con la franja ya empezada.
- Excepción fuera de la tabla: desasociar la reserva de la mesa la devuelve de `finalizada` a `confirmada` (ver "Mesa y anfitrión").

## 9. Manejo de errores
Sin cupo: no se guarda nada y se ofrecen las franjas cercanas con lugar: el mismo día primero, luego los días siguientes, hasta 3. En el formulario público aparecen como "Sin cupo" con franjas para elegir.

## 10. Criterios de aceptación
Reglas con test; recordatorio recibido (necesita probarse a mano, ver "Cómo probar").

## 11. Escenarios de prueba
- Dos reservas simultáneas por el último lugar → una.
- Cancelar libera cupo.
- Tercera reserva activa del mismo teléfono → rechazada.
- Franja sin llegada pasada la tolerancia → `no_presentada` y el cupo vuelve.

## 12. Dependencias
avisos, mesas-y-sesiones, descuentos-puntuales (anfitrión).

## 13. Riesgos conocidos
Reservas falsas: límite por teléfono.

Límites conocidos:
- Quien rota números de teléfono evita el límite por teléfono. Es un límite del producto, no un error.
- El selector de fecha del cliente usa siempre la ventana de 30 días por defecto: no hay una consulta pública de la ventana. El servidor sí aplica la ventana configurada y rechaza lo que la excede.
- El push necesita una compilación de producción con HTTPS y claves VAPID; no se puede probar en desarrollo local.
- Sin push no hay recordatorio, y una reserva hecha desde las 12:00 del mismo día tampoco lo recibe.

## 14. Decisiones pendientes
Resueltas (dueño, 27/11/2026; ver `odd/tasks/reservas.md`, L2 y L3, y ADR-012):

| Tema | Decisión |
| --- | --- |
| Franjas | Fijas por día de la semana, configurables; cada una con cupo en personas |
| Confirmación | Siempre automática si hay cupo (el "grupo grande" de 10 no se usa) |
| Tolerancia de llegada | 15 minutos; vencida, la reserva pasa sola a no presentada y libera el cupo |
| Cancelación | Con el enlace propio, hasta la hora de la reserva |
| Ventana para reservar | 30 días |
| Identidad | Sin cuenta: nombre y teléfono, y gestiona con un enlace propio |
| Límite por teléfono | 2 reservas activas |
| Recordatorio | Push si el cliente lo aceptó; sin push no hay recordatorio |
| Anfitrión | Quien reservó; el mozo confirma los presentes y marca sus ítems |
| Reservas por teléfono | El encargado las carga |
| Aviso al encargado | Sí, push |
| Configuración | Pantalla mínima en el panel de Reservas |

Pendientes de confirmar con el dueño (decisiones del agente):
- Desasociar una reserva de la mesa, mientras no haya descuento de anfitrión aplicado, vuelve la reserva a `confirmada`.
- El beneficio del anfitrión no manda push al dueño (otros descuentos sí).

## 15. Comportamiento implementado

### Cliente
- `/reservar`: fecha, franjas como botones con lugar libre, personas, nombre, teléfono y observaciones. Al reservar lleva a `/reserva/<token>` con "¡Reserva confirmada!" y Copiar/Compartir del enlace. "Reservar" está en la barra inferior del comensal, que ahora tiene 6 ítems.
- `/reserva/<token>`: estado en español y "Cancelar reserva" mientras se pueda. Un token mal formado o desconocido muestra "no encontrada", sin distinguir. La vista no muestra teléfono ni token de otras reservas.
- El token es aleatorio de 128 bits y es la única clave de acceso.
- "Avisarme el día de la reserva" en esa página activa el push del recordatorio (un dispositivo por reserva).

### Panel (`/panel/reservas`)
- **Agenda**: por día, por franja con ocupado/cupo. Acciones: Marcar llegada, No se presentó (desde que empieza la franja) y Cancelar.
- **Reserva telefónica**: el encargado carga una reserva con las mismas validaciones y alternativas sin cupo ("Elegir").
- **Franjas y ajustes**: franjas y cupo por día, tolerancia, ventana y límite por teléfono.
- **Contador** en el menú: reservas confirmadas de hoy que todavía no llegaron.

### Avisos (push)
- Personal con `reservations.manage`: "Reserva nueva" en cada reserva nueva (pública o telefónica); lleva a `/panel/reservas`.
- Cliente: "Hoy tenés tu reserva" a las 12:00 (hora del bar) del día de la reserva, solo si sigue `confirmada` y aceptó el push. No hay push de "reserva confirmada": la propia página ya lo muestra.

### Mesa y anfitrión
- Al abrir la mesa, el mozo puede elegir una de las reservas confirmadas de hoy que aún no tienen mesa; también puede asociarla después con la mesa abierta. Asociar pasa la reserva a `finalizada`. Si la asociación se rechaza, la mesa no se abre.
- Una reserva ocupa una sola mesa, y una mesa tiene una sola reserva. La mesa del mozo muestra "Reserva de Ana · 6 personas", sin teléfono.
- Desasociar: permitido mientras no haya descuento de anfitrión aplicado. La reserva vuelve a `confirmada` y se reprograma el no presentada (si la franja ya pasó la tolerancia, pasa a `no_presentada` de inmediato). Con el beneficio aplicado se rechaza; anulando ese descuento se puede desasociar.
- Anfitrión: el mozo indica los presentes (5 a 50) y marca los ítems del anfitrión. Cada uno recibe un descuento del 100 % (`origen: anfitrion`), sin límite por rol ni aprobación, y se aplica de inmediato. Una vez por sesión (de nuevo solo tras anularlo). Si algún ítem está pagado, anulado o ya totalmente descontado, o hay un pago en curso, se rechaza todo. Un % a toda la cuenta cargado después no cuenta los ítems del anfitrión: se calcula solo sobre el resto.
- Auditoría: `tables.linkReservation`, `tables.unlinkReservation`, `discounts.host`, además de `reservations.create|arrive|cancel|noShow` y `configuracion.reservas`.

## 16. Cómo probar (dueño)
1. **Configurar**: en `/panel/reservas`, pestaña "Franjas y ajustes", cargar franjas y cupo para hoy y los próximos días (por ejemplo 20:00 con cupo 40).
2. **Reservar desde el celular**: abrir `/reservar`, elegir fecha, franja, personas, nombre y teléfono. Debe aparecer "¡Reserva confirmada!" y la reserva en la Agenda, con el cupo ocupado actualizado. Probar una franja sin lugar: debe ofrecer otras.
3. **Cancelar con el enlace**: abrir `/reserva/<token>` y tocar "Cancelar reserva"; el cupo se libera en la Agenda.
4. **No presentada**: dejar una reserva sin llegar. Pasados 15 minutos de la franja queda "No se presentó" y libera el cupo.
5. **Reserva telefónica**: en "Reserva telefónica" cargar una reserva a mano.
6. **Vincular al abrir la mesa**: con una reserva confirmada de hoy, abrir una mesa y elegirla; la reserva pasa a "Llegó" y la mesa muestra "Reserva de …".
7. **Anfitrión**: en esa mesa, cargar pedidos, indicar 5 presentes y marcar los ítems del anfitrión: quedan bonificados al 100 %. Con 4 presentes debe rechazarlo; un segundo intento también.
8. **Push** (solo en la versión de producción con HTTPS y claves VAPID):
   - Con la app del personal suscripta (usuario con `reservations.manage`), hacer una reserva: llega "Reserva nueva".
   - En `/reserva/<token>`, tocar "Avisarme el día de la reserva" y aceptar. A las 12:00 del día de la reserva llega "Hoy tenés tu reserva".
   - Revisar también la barra inferior de 6 ítems en un celular real.
