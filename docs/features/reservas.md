# reservas

Etapa: 5 · Riesgo: medio

## 1. Objetivo
Que los clientes reserven mesa y el bar administre cupos sin sobrevender.

## 2. Alcance
- Formulario: fecha, franja, personas, nombre, teléfono, observaciones.
- Cupos por franja configurables por día.
- Confirmación automática si hay cupo, o manual si el bar lo prefiere.
- Recordatorio el día de la reserva.
- Agenda en el panel; asociar la reserva al abrir la mesa.
- Indicación de que en grupos de 5 o más el anfitrión no paga lo suyo.

## 3. Fuera de alcance
Seña o pago anticipado. Venta de entradas para shows.

## 4. Requisitos funcionales
- RF1. Reservar, ver y cancelar con un enlace propio.
- RF2. El panel confirma, rechaza, marca llegada o no presentada.

## 5. Reglas de negocio
- R1. Una reserva confirmada ocupa cupo; cancelarla lo libera.
- R2. Dos reservas simultáneas nunca superan el cupo de la franja.
- R3. El beneficio del anfitrión requiere una reserva asociada a la sesión (ver descuentos-puntuales).
  - El beneficio del anfitrión (R6 de descuentos-puntuales) se deja para esta feature: llega junto con reservas, no antes.
- R4. Una reserva no presentada pasada la tolerancia queda como `no_presentada` y libera cupo.

## 6. Validaciones
Personas 1–40; fecha futura dentro de la ventana configurada (por defecto 30 días); teléfono válido.

## 7. Permisos
Público para reservar; `reservations.manage` para el panel.

## 8. Estados y transiciones
`pendiente` → `confirmada` | `rechazada`; `confirmada` → `cancelada` | `finalizada` | `no_presentada`; `pendiente` → `cancelada`.

## 9. Manejo de errores
Sin cupo: se ofrecen las franjas cercanas con lugar.

## 10. Criterios de aceptación
Reglas con test; recordatorio recibido.

## 11. Escenarios de prueba
- Dos reservas simultáneas por el último lugar → una.
- Cancelar libera cupo.

## 12. Dependencias
avisos, mesas-y-sesiones.

## 13. Riesgos conocidos
Reservas falsas: límite por teléfono.

## 14. Decisiones pendientes
Duración de franjas, tolerancia de llegada (por defecto 15 minutos), política de cancelación, confirmación automática o manual.
