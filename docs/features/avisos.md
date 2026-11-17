# avisos

Etapa: 2 · Riesgo: bajo

## 1. Objetivo
Avisar a clientes y personal cuando algo cambia, aunque no tengan la app abierta.

## 2. Alcance
- Push web (Android; iPhone con la app agregada a la pantalla de inicio).
- Email con Resend como respaldo.
- Cliente: pedido aceptado y listo, reserva confirmada, recordatorio de reserva.
- Personal: pedido nuevo, llamado de mesa, pago en revisión.
- Dueño: descuento cargado, diferencia de caja.
- Preferencias por usuario.

## 3. Fuera de alcance
WhatsApp y SMS.

## 4. Requisitos funcionales
- RF1. Suscribirse y desuscribirse a push.
- RF2. Cada evento elige canal según preferencias y suscripciones.

## 5. Reglas de negocio
- R1. Sin push disponible, el aviso al cliente sale por email si hay email.
- R2. Un evento no genera dos avisos al mismo destinatario.
- R3. Los envíos corren en actions programadas: nunca bloquean la mutación que los origina.
- R4. Un fallo de envío nunca revierte la operación de negocio.
- R5. El texto no incluye montos ni datos de otros comensales.

## 6. Validaciones
Suscripciones push válidas; emails verificados.

## 7. Permisos
Cada usuario sobre sus preferencias.

## 8. Estados y transiciones
Envío: `pendiente` → `enviado` o `fallido` (con hasta 3 reintentos).

## 9. Manejo de errores
Suscripción vencida: se elimina y se usa el respaldo.

## 10. Criterios de aceptación
Reglas con test; push recibido en Android y email recibido.

## 11. Escenarios de prueba
- Evento repetido → un solo aviso.
- Resend caído → el pedido queda listo igual y el envío se reintenta.

## 12. Dependencias
pedidos-core.

## 13. Riesgos conocidos
Entrega de push en iOS.

## 14. Decisiones pendientes
Ninguna.
