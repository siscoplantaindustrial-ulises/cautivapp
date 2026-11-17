# puntos

Etapa: 5 · Riesgo: alto

## 1. Objetivo
Programa de fidelidad: cada compra pagada suma puntos canjeables por premios.

## 2. Alcance
- Libro `pointsLedger`.
- Acreditación sobre pagos aprobados de clientes registrados.
- Código de socio para acreditar pagos en efectivo.
- Catálogo de premios definidos en productos.
- Canje con cupón único y vencimiento, validado por el mozo.
- Ajustes manuales auditados.

## 3. Fuera de alcance
Niveles de socio.

## 4. Requisitos funcionales
- RF1. Ver saldo e historial.
- RF2. Canjear y mostrar el cupón.
- RF3. El mozo valida el cupón y el producto entra a la cuenta en $0.

## 5. Reglas de negocio
- R1. Se acredita sobre lo pagado neto de descuentos, sin propina.
- R2. Un pago acredita una sola vez (idempotencia por paymentId).
- R3. Una devolución revierte puntos en proporción.
- R4. El saldo se calcula del libro; nunca se edita.
- R5. Un cupón se usa una vez, antes de su vencimiento y en el tenant que lo emitió.
- R6. No se puede canjear con saldo insuficiente.

## 6. Validaciones
Código de cupón aleatorio; ajustes con motivo.

## 7. Permisos
Cliente sobre sus puntos; `coupons.redeem`; `points.manage`.

## 8. Estados y transiciones
Cupón: `emitido` → `usado` | `vencido` | `anulado` (devuelve puntos).

## 9. Manejo de errores
Cupón vencido o usado: mensaje claro al mozo.

## 10. Criterios de aceptación
Reglas con test.

## 11. Escenarios de prueba
- Webhook duplicado → puntos una vez.
- Devolución parcial del 50 % → revierte la mitad.
- Cupón usado dos veces → segunda rechazada.

## 12. Dependencias
pagos-mercadopago, roles-y-acceso.

## 13. Riesgos conocidos
Inflación: los premios se definen en productos, no en pesos.

## 14. Decisiones pendientes
Tasa de suma, premios y vencimiento de puntos y cupones (configurables, el programa arranca desactivado hasta definirlos).
