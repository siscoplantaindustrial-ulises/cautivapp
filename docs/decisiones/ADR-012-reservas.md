# ADR-012: Reservas, cupo por franja y enlace propio

Estado: aceptada, 27/11/2026. Decisiones del dueño: L2 de `odd/tasks/reservas.md`; del agente: L3.

## Contexto
reservas (docs/features/reservas.md) deja reservar mesa sin cuenta, con nombre y teléfono, y administrar la reserva con un enlace propio. El bar define franjas fijas por día de la semana con un cupo en personas. Dos personas que reservan a la vez no pueden superar el cupo (R2), y una reserva no presentada tiene que liberar el lugar sola (R4).

## Problema
1. Cómo garantizar que el cupo no se sobrevenda con reservas simultáneas.
2. Cómo dar acceso a una reserva sin cuenta, sin exponer datos de otras.
3. Cómo liberar el cupo de quien no llega, sin depender de que alguien lo marque.

## Alternativas
- Cupo: (a) un contador por franja en una tabla aparte (`reservationSlots`); (b) sumar las reservas de la franja dentro de la misma mutation (elegida).
- Acceso: (a) código corto o teléfono como clave; (b) token aleatorio de 128 bits como única clave (elegida).
- No presentada: (a) cron periódico que barre las vencidas; (b) una función programada por reserva en `inicio + tolerancia` (elegida).

## Decisión
**Modelo de cupo.** Cada franja (`dia` 0 = domingo, `hora` "HH:MM" en `zonaHoraria`) tiene su propio cupo en personas; una reserva ocupa solo el cupo de su franja. Ocupan cupo `pendiente`, `confirmada` y `finalizada` (el grupo que ya llegó sigue ocupando); `cancelada`, `rechazada` y `no_presentada` lo liberan (R1, R4). No hay contador guardado: la ocupación se calcula sumando las reservas de la franja (índice `by_fecha_hora`), así nunca puede desfasarse de las reservas. Sin franjas configuradas para un día de la semana, ese día no recibe reservas (por defecto no hay ninguna).

**Atomicidad por OCC de Convex.** `crearReserva` (`convex/_lib/reservas.ts`) lee la ocupación de la franja y escribe la reserva en la misma mutation. Convex ejecuta las mutations como transacciones serializables con control optimista: dos reservas por el último lugar leen el mismo rango del índice, la segunda en confirmar detecta el cambio y se reintenta contra el estado nuevo, donde ya no hay cupo. Nunca se suma fuera de la transacción ni se guarda un contador separado. Sin cupo no se guarda nada y el error `CONFLICT` lleva las franjas cercanas con lugar: el mismo día primero (la hora más cercana primero), luego los días siguientes dentro de la ventana, hasta 3. La reserva telefónica del encargado omite el límite por teléfono pero nunca el cupo.

**Reglas de entrada.** Personas 1–40; fecha desde hoy hasta hoy + `ventanaDias` (30) en la hora del bar, con la franja existente y todavía no empezada; teléfono argentino normalizado como en take away (el mismo número escrito distinto cuenta una vez). Reservas activas por teléfono (`confirmada` o `pendiente` cuya franja no empezó): máximo `limitePorTelefono` (2). Siempre se guarda `confirmada` (confirmación automática); `pendiente` y `rechazada` existen en el modelo de estados (S8) pero ningún flujo los crea hoy.

**Acceso por token.** Al reservar se devuelve un token aleatorio de 128 bits (hex de 32 caracteres, el mismo generador que take away). Es la única clave: ver (`reservas:porToken`) y cancelar (`reservas:cancelar`) buscan por el índice `by_token`; un token mal formado, desconocido o alterado devuelve nulo o `NOT_FOUND`, sin distinguir. La vista pública incluye solo esa reserva y nunca el teléfono ni el token; la disponibilidad muestra solo lugares libres por franja. El token no se guarda en la auditoría ni se muestra al personal. Cancelar se permite hasta el inicio de la franja.

**No presentada automática.** Al reservar se programa `reservas:vencer` en `inicio + toleranciaMin` (15). Si la reserva sigue `confirmada` pasa a `no_presentada` y libera el cupo; si ya fue cancelada o marcada llegada, no hace nada (idempotente). Si el bar subió la tolerancia después de reservar, vuelve a programarse para el nuevo plazo. Marcar llegada (panel, y la mesa en una etapa posterior) pasa a `finalizada` antes de ese momento. Se eligió una función programada por reserva y no un cron: es exacta, no barre filas y no depende de un intervalo.

**Transiciones (S8).** `pendiente` → `confirmada` | `rechazada` | `cancelada`; `confirmada` → `cancelada` | `finalizada` | `no_presentada`; el resto es ilegal y devuelve `INVALID_TRANSITION`. El personal marca "no presentada" a mano solo con la franja ya empezada.

**Permisos y auditoría.** Público: disponibilidad, reservar, ver y cancelar con token (`publicQuery` / `publicMutation`, listados en `wrapper-coverage`). Panel: todo con `reservations.manage`. Se auditan la carga telefónica, llegada, cancelación, no presentada manual y el cambio de franjas y ajustes (catálogo de auditoría); la no presentada automática la hace el sistema y no tiene actor.

## Justificación
Sumar dentro de la transacción es la forma más simple de que R2 se cumpla por construcción: no hay un contador que pueda quedar mal ni un candado que administrar. El token de 128 bits no se adivina ni se enumera, y como es la única clave no hace falta cuenta. La función programada libera el cupo en el instante exacto que dice la spec.

## Consecuencias
- Cada reserva lee todas las de su franja: acotado por el cupo (como mucho unas decenas de filas por franja).
- Dos reservas de la misma franja se serializan; en una noche de mucha demanda pueden reintentarse, siempre con el resultado correcto.
- Cambiar el cupo de una franja no toca las reservas ya hechas: si baja por debajo de lo reservado, simplemente no entran reservas nuevas.
- El recordatorio, el aviso al encargado y el vínculo con la sesión de mesa (anfitrión) se agregaron sin cambiar este modelo (ver abajo).

## Ampliación: avisos y mesa (T4 y T5)
**Avisos.** "Reserva nueva" al personal con `reservations.manage` en cada reserva (clave `reserva.nueva:<id>`). El comensal activa "Avisarme el día de la reserva" con su token: la suscripción vive en `reservationPushSubscriptions` (un dispositivo por reserva; solo el token la crea o la quita). El recordatorio se programa al reservar para las 12:00 de la hora del bar y sale solo si la reserva sigue `confirmada` y tiene dispositivo (clave `reserva.recordatorio:<id>`); una reserva hecha desde las 12:00 del mismo día no lo recibe. La cola compartida de avisos ensanchó `notificationDeliveries`: `userId` pasa a opcional y se suma `reservaId` como destinatario alternativo. No se manda "reserva confirmada": la página del enlace ya lo muestra.

**Mesa y anfitrión.** `tableSessions.reservaId` (índice `by_reserva`). Asociar la reserva (al abrir la mesa o después) exige una reserva confirmada de hoy sin mesa, y la pasa a `finalizada`; si se rechaza al abrir, la apertura se revierte. El anfitrión es quien reservó: el mozo confirma 5 a 50 presentes y marca sus ítems; cada uno recibe un descuento del 100 % con `origen: "anfitrion"`, sin límite por rol ni aprobación, una vez por sesión, y todo se rechaza junto si algún ítem está pagado, anulado o ya descontado, o hay un pago en curso. Desasociar se permite mientras no haya descuento de anfitrión aplicado: la reserva vuelve a `confirmada` y se reprograma `reservas:vencer` (o pasa a `no_presentada` si ya venció la tolerancia). Esa vuelta queda fuera de la tabla S8 y está por confirmar con el dueño. No hay push al dueño por el beneficio del anfitrión.
