# pago-en-mesa

Etapa: 4 · Riesgo: alto

## 1. Objetivo
Que la mesa se pague desde el celular, completa, en partes iguales o por monto, sin cobrar de más.

## 2. Alcance
- Pagar todo, partes iguales o un monto, con Mercado Pago.
- Propina opcional: porcentajes sugeridos o monto libre.
- Reservas de saldo durante el pago en curso (`balanceHolds`).
- Cobro en efectivo o transferencia registrado por el mozo.
- Cierre de la mesa cuando el saldo llega a cero.

## 3. Fuera de alcance
Pago por ítems (pago-por-items).

Ya existe (cuenta-en-vivo, ADR-009): el cobro manual de mesa por el saldo completo, con un pago por pedido y sin `sessionId` en `payments`. Esta feature se encarga de los pagos a nivel sesión, parciales, por partes o por monto, y de las reservas; deberá convivir con ese cobro y con el saldo de la cuenta (`convex/_lib/cuenta.ts`), y hará que "en proceso" de una mesa deje de ser 0.

## 4. Requisitos funcionales
- RF1. Elegir forma, ver el monto calculado, sumar propina y pagar.
- RF2. Ver al instante cuánto falta.
- RF3. El mozo registra cobros manuales.

## 5. Reglas de negocio
- R1. El monto lo calcula el servidor según la forma elegida; el cliente solo elige forma, partes o monto.
- R2. Partes iguales: saldo dividido por participantes con `allocate`; cada parte pagada se descuenta del saldo.
- R3. Un monto libre debe ser > 0 y ≤ saldo disponible (saldo − reservas activas).
- R4. Iniciar un pago crea una reserva de saldo; dos pagos simultáneos nunca reservan más que el saldo.
- R5. Una reserva no se libera por tiempo sin consultar antes el estado real del pago (ADR-004).
- R6. Un pago aprobado después de liberada su reserva se acepta si hay saldo; si genera excedente, queda en revisión con aviso al dueño.
- R7. La propina va aparte: no reduce saldo ni suma puntos.
- R8. Cobro manual: idempotente, requiere caja abierta, registra quién lo cargó.
- R9. La suma de pagos aprobados nunca supera el total exigible.

## 6. Validaciones
Participantes 2–30; propina ≥ 0 y ≤ 100 % del monto.

## 7. Permisos
Comensal con acceso; `payments.register` para manuales.

## 8. Estados y transiciones
Pago: ver pagos-mercadopago. Reserva: `activa` → `consumida` | `liberada`.

## 9. Manejo de errores
Saldo cambió mientras elegía: se recalcula y se pide confirmar el nuevo monto.

## 10. Criterios de aceptación
Reglas con test; pruebas financieras de `docs/testing.md` en verde.

## 11. Escenarios de prueba
- $10.000 entre 3 → 3.333,34 + 3.333,33 + 3.333,33.
- Dos personas pagan el saldo completo a la vez → una reserva, la otra recibe el saldo restante.
- Reserva vencida con pago todavía en proceso → se consulta antes de liberar.
- Pago tardío con excedente → en revisión.
- Efectivo doble toque → un solo cobro.

## 12. Dependencias
pagos-mercadopago, cuenta-en-vivo, caja-diaria.

## 13. Riesgos conocidos
Concurrencia y pagos tardíos: los de mayor riesgo del proyecto.

## 14. Decisiones pendientes
Porcentajes sugeridos de propina (por defecto 0, 10 y 15 %). Quién corrige cobros en efectivo.
