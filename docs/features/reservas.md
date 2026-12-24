# reservas

Etapa: 5 · Riesgo: medio

## 1. Objetivo
Que los clientes reserven mesa y el bar administre cupos sin sobrevender.

## 2. Alcance
- Formulario: fecha, hora, personas, nombre, teléfono, observaciones.
- Una sola ventana horaria, igual todos los días y configurable (por defecto de 20:00 a 22:00): se reserva a cualquier minuto entre "desde" y "hasta", los dos incluidos; antes o después no. El cupo es uno por noche, en MESAS (por defecto 15 mesas de 2 personas, configurables en el panel), sin importar la hora que elija cada uno. Una reserva ocupa mesas = personas ÷ personas por mesa, redondeado para arriba (con 2 por mesa: 1–2 personas → 1 mesa, 3–4 → 2, 5–6 → 3). El comensal elige la cantidad de personas y ve "Hay lugar" o "Sin lugar para N esa noche"; nunca cuántas mesas quedan.
- Confirmación siempre automática si hay cupo.
- Recordatorio el día de la reserva, por push, si el cliente lo aceptó.
- Agenda en el panel; asociar la reserva al abrir la mesa.
- Vista del mes en el panel con totales y exportación a CSV/Excel, con todo el historial (ver apartado 15).
- Fuera de esa vista: no se editan reservas desde el mes (la Agenda del día conserva sus acciones) y no hay reportes más allá de los totales (`reportes` sigue en pausa).
- Beneficio del anfitrión en grupos de 5 o más (R6 de descuentos-puntuales).

## 3. Fuera de alcance
Seña o pago anticipado. Venta de entradas para shows.

## 4. Requisitos funcionales
- RF1. Reservar, ver y cancelar con un enlace propio.
- RF2. El panel marca llegada o no presentada, cancela y carga reservas que llegan por teléfono. Confirmar y rechazar existen como estados, pero ningún flujo los usa: la confirmación es automática, así que el panel no tiene esos botones.

## 5. Reglas de negocio
- R1. Una reserva confirmada ocupa cupo; cancelarla lo libera. Ocupan cupo `pendiente`, `confirmada` y `finalizada` (el grupo que ya llegó sigue ocupando).
- R2. Dos reservas simultáneas nunca superan el cupo de la noche, aunque elijan minutos distintos.
- R3. El beneficio del anfitrión requiere una reserva asociada a la sesión (ver descuentos-puntuales).
  - Hecho. El anfitrión es quien reservó: el mozo confirma 5 o más presentes y marca los ítems del anfitrión; quedan bonificados al 100 %, sin tope, también en noches de show, una vez por sesión.
- R4. Una reserva no presentada pasada la tolerancia queda como `no_presentada` y libera cupo. Es automático: a la hora elegida más 15 minutos.
- R5. El cupo es uno por noche, en mesas: la suma de las mesas de las reservas de esa fecha que ocupan cupo, más las que necesita la nueva, no supera las mesas configuradas. Con 15 mesas, si ya se reservaron 14, entra una reserva de 1 o 2 personas pero no una de 3. Las mesas de una reserva se calculan al reservar y quedan guardadas: cambiar "Personas por mesa" no toca reservas ya hechas (una reserva anterior a este cambio, sin mesas guardadas, se calcula con el valor vigente). Cancelar y no presentada liberan sus mesas.
- R6. Máximo 2 reservas activas por teléfono (`confirmada` cuya hora elegida no llegó). El mismo número escrito distinto cuenta una vez. La reserva telefónica del encargado omite este límite, nunca el cupo.
- R9. Doble toque en "Reservar": una reserva activa con el mismo teléfono, fecha, hora y cantidad de personas se rechaza ("Ya tenés una reserva igual…") y queda una sola. Otra hora u otra cantidad es otra reserva. (La reserva telefónica del encargado no aplica este chequeo.)
- R10. No se puede bajar las mesas por debajo de lo ya reservado ni achicar el horario dejando afuera reservas vigentes (decisión del dueño: "no se puede hacer eso"). Desde hoy en adelante, si alguna noche ya tiene más mesas ocupadas que las nuevas, o hay reservas `pendiente`/`confirmada` por venir fuera de la nueva ventana, el guardado se rechaza con CONFLICT y un mensaje con la noche o la cantidad; la configuración no cambia. Cancelar esas reservas primero lo permite.
- R7. Se puede cancelar con el enlace hasta la hora elegida.
- R8. Fechas y horas se leen en la zona horaria del bar. Todos los días de la semana reciben reservas (no hay días cerrados); sin configurar, rige 20:00–22:00 con 15 mesas de 2 personas.

## 6. Validaciones
Personas 1–40 (un grupo que necesita más mesas que las libres no entra: "Sin lugar"); fecha desde hoy hasta hoy + ventana configurada (por defecto 30 días), con una hora "HH:MM" entre "desde" y "hasta" (inclusive) que todavía no pasó; teléfono válido (normalizado como take away); observaciones hasta 300 caracteres visibles (un emoji cuenta 1).

Fuera de la ventana el error es "Solo se puede reservar entre 20:00 y 22:00, ni antes ni después." (con la ventana configurada).

Ajustes del bar: "desde" y "hasta" en HH:MM con "desde" anterior a "hasta"; mesas para reservas 1–200 por noche; personas por mesa 1–20; tolerancia 1–240 minutos; ventana 1–365 días; límite por teléfono 1–20.

## 7. Permisos
Público para reservar, ver y cancelar con el enlace; `reservations.manage` para el panel. Abrir la mesa y asociar la reserva: `tables.open` (el teléfono solo se ve con `reservations.manage`, nunca el token). Beneficio del anfitrión: `discounts.apply`.

## 8. Estados y transiciones
`pendiente` → `confirmada` | `rechazada`; `confirmada` → `cancelada` | `finalizada` | `no_presentada`; `pendiente` → `cancelada`.

Hoy toda reserva nace `confirmada`. `pendiente` y `rechazada` quedan en el modelo pero ningún flujo las crea.
- `finalizada` ("Llegó" en el panel): marcar llegada, o asociar la reserva a una mesa.
- `no_presentada`: sola a la hora elegida + tolerancia; a mano desde el panel solo desde la hora elegida.
- Excepción fuera de la tabla: desasociar la reserva de la mesa la devuelve de `finalizada` a `confirmada` (ver "Mesa y anfitrión").

## 9. Manejo de errores
Sin cupo: no se guarda nada y se ofrecen las noches cercanas donde ESE grupo entra, sin mostrar cuántas mesas quedan: de a una distancia de días, la anterior antes que la posterior, hasta 3, dentro de la ventana de días. En el formulario público aparecen como "Sin cupo" con noches para elegir.

## 10. Criterios de aceptación
Reglas con test; recordatorio recibido (necesita probarse a mano, ver "Cómo probar").

## 11. Escenarios de prueba
- Dos reservas simultáneas por el último lugar → una (también con horas distintas la misma noche).
- 19:59 se rechaza; 20:00, 21:37 y 22:00 entran; 22:01 se rechaza.
- Con 15 mesas y 14 ocupadas: entran 1 y 2 personas, no 3.
- Mesas por reserva con 2 por mesa: 1–2 personas → 1, 3–4 → 2, 5 → 3; con 4 por mesa: 1–4 → 1, 5–8 → 2.
- La disponibilidad pública no muestra cuántas mesas quedan.
- Cancelar libera cupo.
- Tercera reserva activa del mismo teléfono → rechazada.
- Reserva sin llegada pasada la hora elegida más la tolerancia → `no_presentada` y el cupo vuelve.

## 12. Dependencias
avisos, mesas-y-sesiones, descuentos-puntuales (anfitrión).

## 13. Riesgos conocidos
Reservas falsas: límite por teléfono.

Datos viejos: un entorno que todavía guarda `configuracion.reservas.franjas` (franjas por día, de antes del cambio L14) sigue funcionando: ese campo se ignora, rige 20:00–22:00 con 15 mesas de 2 personas hasta que se guarde el horario en el panel, y al guardar se descarta. Lo mismo con el `cupo` en personas de la versión anterior: se ignora y se descarta al guardar.

Límites conocidos:
- Quien rota números de teléfono evita el límite por teléfono. Es un límite del producto, no un error.
- El selector de fecha del cliente usa siempre la ventana de 30 días por defecto: no hay una consulta pública de la ventana. El servidor sí aplica la ventana configurada y rechaza lo que la excede.
- El push necesita una compilación de producción con HTTPS y claves VAPID; no se puede probar en desarrollo local.
- El endpoint push del recordatorio solo se acepta en servicios Web Push reales (https en fcm.googleapis.com, updates.push.services.mozilla.com, web.push.apple.com, *.push.apple.com y *.notify.windows.com, sin usuario ni puerto raro); cualquier otro host es INVALID_INPUT.
- Sin push no hay recordatorio, y una reserva hecha desde las 12:00 del mismo día tampoco lo recibe.

## 14. Decisiones pendientes
Resueltas (dueño, 27/11/2026; ver `odd/tasks/reservas.md`, L2 y L3, y ADR-012):

| Tema | Decisión |
| --- | --- |
| Horario | Cambio de requisito (L14, 27/11/2026): una sola ventana igual todos los días, configurable (20:00–22:00 por defecto), cualquier minuto con los extremos incluidos. Reemplaza las franjas fijas por día de la semana (L2) |
| Cupo | Cambio de requisito (L16, 27/11/2026): uno por noche, en mesas (15 por defecto, de 2 personas cada una, configurables), sin importar la hora elegida. Una reserva ocupa ceil(personas ÷ personas por mesa) mesas; el comensal ve solo si su grupo entra, no cuántas mesas quedan. Reemplaza el cupo en personas (40) de L14 |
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
- `/reservar`: fecha, una entrada de hora limitada a la ventana (grande, pensada para el celular) con "Hay lugar" o "Sin lugar para N esa noche" según las personas elegidas (sin contar mesas), personas, nombre, teléfono y observaciones. Personas es un número de 1 a 40 y el teléfono admite hasta 30 caracteres. Si la navegación falla tras reservar, se muestra un enlace "Abrila acá" a la reserva (no se vuelve a habilitar el formulario). Al reservar lleva a `/reserva/<token>` con "¡Reserva confirmada!" y Copiar/Compartir del enlace. "Reservar" está en la barra inferior del comensal, que ahora tiene 6 ítems.
- `/reserva/<token>`: estado en español y "Cancelar reserva" mientras se pueda. Un token mal formado o desconocido muestra "no encontrada", sin distinguir. La vista no muestra teléfono ni token de otras reservas.
- El token es aleatorio de 128 bits y es la única clave de acceso.
- "Avisarme el día de la reserva" en esa página activa el push del recordatorio (un dispositivo por reserva).

### Panel (`/panel/reservas`)
- **Agenda**: por día, la ventana, "N de M mesas ocupadas" de la noche y las reservas ordenadas por hora (cada una con su hora elegida, sus personas y sus mesas). Acciones: "Llegó" a la vista y, en el menú "⋯", llamar, "No se presentó" (desde la hora elegida) y "Cancelar reserva".
- **Mes** (historial, `odd/tasks/reservas-historial.md`): calendario del mes con las mesas reservadas por día. Tocar un día abre la Agenda en esa fecha, donde siguen las acciones; la vista del mes no edita reservas. "Mes anterior" y "Mes siguiente" navegan sin límite hacia atrás (todo el historial) y hacia adelante. La pestaña siempre abre en el mes actual del bar, no en la fecha elegida en la Agenda. Los totales del mes son "Mesas reservadas", "Personas", "Llegaron", "No se presentaron" y "Canceladas". Cuentan como reservadas `confirmada`, `finalizada` y `no_presentada`; "Llegaron" es `finalizada`; `pendiente` y `rechazada` no cuentan. Las mesas de cada reserva son las guardadas (las anteriores a ese cambio, ceil(personas ÷ personas por mesa) con el valor vigente). El mes es el mes calendario de la fecha en la zona horaria del bar. Sin reservas: "No hay reservas en este mes."
- **Exportar el mes**: el botón "Exportar el mes a CSV/Excel" descarga `reservas-AAAA-MM.csv`, una fila por reserva con Fecha, Hora, Nombre, Teléfono (con formato `+54 XX XXXX-XXXX`, para que Excel lo conserve como texto), Personas, Mesas, Estado y Origen ("Web" o "Staff"). Usa `;` como separador, BOM UTF-8 y fin de línea CRLF para que Excel en español lo abra bien, con comillas donde hace falta. El nombre que empieza con `=`, `+`, `-`, `@`, tabulador o retorno se guarda con un apóstrofe delante, para que Excel no lo ejecute como fórmula. Si falla: "No pudimos preparar el archivo. Probá de nuevo."
- Las consultas `reservasPanel:mes` y `reservasPanel:exportarMes` exigen `reservations.manage`, como la Agenda, y leen un rango del índice `by_fecha_hora`: cualquier mes pasado cuesta lo mismo, sin índice nuevo.
- **Reserva telefónica** (botón "Nueva reserva"): el encargado carga una reserva con una entrada de hora limitada a la ventana, las mismas validaciones, el mismo "Hay lugar" / "Sin lugar para N esa noche" y noches alternativas sin cupo ("Elegir").
- **Configuración**: "Desde", "Hasta", "Mesas para reservas", "Personas por mesa", tolerancia, ventana y límite por teléfono.
- **Contador** en el menú: reservas confirmadas de hoy que todavía no llegaron.

### Avisos (push)
- Personal con `reservations.manage`: "Reserva nueva" en cada reserva nueva (pública o telefónica); lleva a `/panel/reservas`.
- Cliente: "Hoy tenés tu reserva" a las 12:00 (hora del bar) del día de la reserva, solo si sigue `confirmada` y aceptó el push. No hay push de "reserva confirmada": la propia página ya lo muestra.

### Mesa y anfitrión
- Al abrir la mesa, el mozo puede elegir una de las reservas confirmadas de hoy que aún no tienen mesa; también puede asociarla después con la mesa abierta. Asociar pasa la reserva a `finalizada`. Si la asociación se rechaza, la mesa no se abre.
- Una reserva ocupa una sola mesa, y una mesa tiene una sola reserva. La mesa del mozo muestra "Reserva de Ana · 6 personas", sin teléfono.
- Desasociar: permitido mientras no haya descuento de anfitrión aplicado. La reserva vuelve a `confirmada` y se reprograma el no presentada (si la hora elegida ya pasó la tolerancia, pasa a `no_presentada` de inmediato). Con el beneficio aplicado se rechaza; anulando ese descuento se puede desasociar.
- Anfitrión: el mozo indica los presentes (5 a 50) y marca los ítems del anfitrión. Cada uno recibe un descuento del 100 % (`origen: anfitrion`), sin límite por rol ni aprobación, y se aplica de inmediato. Con promos (promos R5): un ítem bonificado al anfitrión no recibe promo; si ya la tenía, la pierde, devuelve su uso y se recuentan los pares del 2x1 de la mesa, y el 100 % queda sobre el precio de lista. Anular después ese descuento no restituye la promo. Una vez por sesión (de nuevo solo tras anularlo). Si algún ítem está pagado, anulado o ya totalmente descontado, o hay un pago en curso, se rechaza todo. Un % a toda la cuenta cargado después no cuenta los ítems del anfitrión: se calcula solo sobre el resto.
- Auditoría: `tables.linkReservation`, `tables.unlinkReservation`, `discounts.host`, además de `reservations.create|arrive|cancel|noShow` y `configuracion.reservas`.

## 16. Cómo probar (dueño)
1. **Configurar**: en `/panel/reservas`, pestaña "Configuración", revisar "Desde" 20:00, "Hasta" 22:00, "Mesas para reservas" 15 y "Personas por mesa" 2 (ya vienen por defecto) y guardar.
2. **Reservar desde el celular**: abrir `/reservar`, elegir fecha, una hora cualquiera entre 20:00 y 22:00 (probar 21:37, y 19:59 o 22:01, que se rechazan), personas, nombre y teléfono. Debe aparecer "¡Reserva confirmada!" y la reserva en la Agenda, con sus mesas y "N de 15 mesas ocupadas" actualizado (4 personas = 2 mesas). Reservar otra a una hora distinta suma al mismo cupo. Ejemplo del dueño: con 15 mesas, cargar por teléfono reservas hasta que la Agenda diga "14 de 15 mesas ocupadas" (por ejemplo 7 reservas de 4 personas); en `/reservar`, 1 o 2 personas muestran "Hay lugar" y 3 personas muestran "Sin lugar para 3 esa noche" (sin decir cuántas mesas quedan); reservar 3 personas debe ofrecer otras noches, y reservar 2 entra. Cancelar una de las reservas libera sus mesas.
3. **Cancelar con el enlace**: abrir `/reserva/<token>` y tocar "Cancelar reserva"; el cupo se libera en la Agenda.
4. **No presentada**: dejar una reserva sin llegar. Pasados 15 minutos de la hora elegida queda "No se presentó" y libera el cupo.
5. **Reserva telefónica**: con "Nueva reserva" cargar una reserva a mano.
6. **Vincular al abrir la mesa**: con una reserva confirmada de hoy, abrir una mesa y elegirla; la reserva pasa a "Llegó" y la mesa muestra "Reserva de …".
7. **Anfitrión**: en esa mesa, cargar pedidos, indicar 5 presentes y marcar los ítems del anfitrión: quedan bonificados al 100 %. Con 4 presentes debe rechazarlo; un segundo intento también.
8. **Push** (solo en la versión de producción con HTTPS y claves VAPID):
   - Con la app del personal suscripta (usuario con `reservations.manage`), hacer una reserva: llega "Reserva nueva".
   - En `/reserva/<token>`, tocar "Avisarme el día de la reserva" y aceptar. A las 12:00 del día de la reserva llega "Hoy tenés tu reserva".
   - Revisar también la barra inferior de 6 ítems en un celular real.
9. **Mes y exportación**: en la pestaña "Mes", ver el calendario con las mesas por día y los totales ("Mesas reservadas", "Personas", "Llegaron", "No se presentaron", "Canceladas"). Tocar un día abre la Agenda en esa fecha. Con "Mes anterior" llegar a un mes viejo. Tocar "Exportar el mes a CSV/Excel" y abrir `reservas-AAAA-MM.csv` en Excel: tildes y columnas bien, una fila por reserva.
