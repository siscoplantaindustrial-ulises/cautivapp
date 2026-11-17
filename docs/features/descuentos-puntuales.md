# descuentos-puntuales

Etapa: 4 · Riesgo: alto

## 1. Objetivo
Que el mozo cargue al momento el descuento que indica el dueño, con trazabilidad completa.

## 2. Alcance
- Descuento por porcentaje o monto sobre la cuenta de la sesión o un ítem.
- Motivo y "autorizado por" obligatorios.
- Aviso al dueño de cada descuento.
- Límite por rol configurable, apagado por defecto.
- Beneficio del anfitrión en grupos de 5 o más.

## 3. Fuera de alcance
Promos automáticas (promos).

## 4. Requisitos funcionales
- RF1. Cargar, ver y anular un descuento antes del pago de lo afectado.
- RF2. El comensal lo ve al instante en su cuenta.

## 5. Reglas de negocio
- R1. Motivo y autorizado por obligatorios; se audita.
- R2. Si el límite del rol está activo y se supera, el descuento queda pendiente hasta que lo apruebe un usuario con permiso.
- R3. No se descuenta lo ya pagado.
- R4. El descuento se reparte entre los ítems afectados con `allocate`.
- R5. Idempotente: el mismo envío no aplica dos veces.
- R6. Anfitrión: solo si la sesión tiene reserva y el mozo confirma 5 o más presentes; sus ítems marcados quedan bonificados al 100 %, sin tope, también en noches de show; una vez por sesión.

## 6. Validaciones
Porcentaje 1–100; monto ≤ lo afectado.

## 7. Permisos
`discounts.apply`.

## 8. Estados y transiciones
`aplicado` | `pendiente_aprobacion` → `aplicado` | `rechazado`; `aplicado` → `anulado` antes del pago.

## 9. Manejo de errores
Ítem ya pagado: se indica y no se aplica.

## 10. Criterios de aceptación
Reglas con test; dueño recibe el aviso.

## 11. Escenarios de prueba
- 15 % sobre una cuenta con un ítem ya pagado → solo sobre lo pendiente.
- Doble envío → un descuento.
- Beneficio del anfitrión con 4 presentes → rechazado; con 5 → aplicado; segundo intento → rechazado.

## 12. Dependencias
cuenta-en-vivo, auditoria, avisos.

## 13. Riesgos conocidos
Abuso por parte del personal: mitigado con aviso al dueño y reportes.

## 14. Decisiones pendientes
Límites por rol (por defecto, desactivados).
