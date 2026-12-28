# avisos

Etapa: 2 · Riesgo: bajo

## 1. Objetivo
Avisar a clientes y personal cuando algo cambia, aunque no tengan la app abierta.

## 2. Alcance
- Push web (Android; iPhone con la app agregada a la pantalla de inicio).
- Cliente: pedido aceptado y listo, reserva confirmada, recordatorio de reserva.
  - Reservas (hecho): el recordatorio "Hoy tenés tu reserva" sale a las 12:00 (hora del bar) del día, clave `reserva.recordatorio:<id>`, solo si la reserva sigue confirmada y el cliente aceptó el push en `/reserva/<token>` (sin cuenta: el destinatario es la reserva). "Reserva confirmada" no se manda a propósito: la página de la reserva ya lo muestra.
  - Personal con `reservations.manage`: "Reserva nueva" (clave `reserva.nueva:<id>`) en cada reserva, pública o telefónica; enlaza a `/panel/reservas`.
- Personal: pedido nuevo, llamado de mesa, pago en revisión.
- Dueño: descuento cargado, diferencia de caja. "Descuento cargado" (clave `descuento.aplicado:<id>`) se manda al dueño cuando un descuento se aplica directo.
- Quienes aprueban descuentos (`discounts.approve`, el dueño incluido): "Descuento para aprobar" (clave `descuento.pendiente:<id>`) cuando un descuento supera el límite del rol y queda pendiente; enlaza a `/panel/descuentos`. Reemplaza al "Descuento cargado" de ese descuento. Ninguno de los dos lleva montos, motivo ni autorizador (R5).
- Preferencias por usuario.

## 3. Fuera de alcance
WhatsApp y SMS.

## 4. Requisitos funcionales
- RF1. Suscribirse y desuscribirse a push.
- RF2. Cada evento elige canal según preferencias y suscripciones.

## 5. Reglas de negocio
- R2. Un evento no genera dos avisos al mismo destinatario.
- R3. Los envíos corren en actions programadas: nunca bloquean la mutación que los origina.
- R4. Un fallo de envío nunca revierte la operación de negocio.
- R5. El texto no incluye montos ni datos de otros comensales.

## 6. Validaciones
Suscripciones push válidas.

## 7. Permisos
Cada usuario sobre sus preferencias.

## 8. Estados y transiciones
Envío: `pendiente` → `enviado` o `fallido` (con hasta 3 reintentos).

## 9. Manejo de errores
Suscripción vencida: se elimina.

## 10. Criterios de aceptación
Reglas con test; push recibido en Android.

## 11. Escenarios de prueba
- Evento repetido → un solo aviso.
- Servicio push caído → el pedido queda listo igual y el envío se reintenta.

## 12. Dependencias
pedidos-core.

## 13. Riesgos conocidos
Entrega de push en iOS.

## 14. Decisiones pendientes
Ninguna.
- El personal no tiene pantalla para activar ni apagar los avisos: el dueño pidió sacar el recuadro del panel (28/12/2026). Las suscripciones existentes siguen activas; `PreferenciasAvisos` queda en el código sin usarse.
