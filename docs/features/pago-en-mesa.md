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

Existía (cuenta-en-vivo, ADR-009): el cobro manual de mesa por el saldo completo, con un pago por pedido y sin `sessionId` en `payments`. Esta feature lo reemplaza con pagos a nivel sesión (ADR-010, que enmienda ADR-009): parciales, por partes o por monto, con reservas de saldo. `comandas:cobrar` delega en el cobro de sesión y "en proceso" de una mesa incluye reservas y pagos en curso. Los pagos de take-away y viandas siguen siendo por pedido.

## 4. Requisitos funcionales
- RF1. Elegir forma, ver el monto calculado, sumar propina y pagar.
- RF2. Ver al instante cuánto falta.
- RF3. El mozo registra cobros manuales.

## 5. Reglas de negocio
- R1. El monto lo calcula el servidor según la forma elegida; el cliente solo elige forma, partes o monto.
- R2. Partes iguales: saldo dividido por participantes con `allocate`; cada parte pagada se descuenta del saldo. La mesa guarda solo cuántas partes son y cuántas se pagaron; cada parte es `allocate(saldo disponible, partes que faltan)`, así las comandas nuevas las absorben las partes restantes. La fija el primero que elige partes iguales ("dividida en 3", "faltan 2 de 3") y se puede cambiar mientras no haya una parte pagada ni en curso.
- R3. Un monto libre debe ser > 0 y ≤ saldo disponible (saldo − reservas activas).
- R4. Iniciar un pago crea una reserva de saldo; dos pagos simultáneos nunca reservan más que el saldo.
- R5. Una reserva no se libera por tiempo sin consultar antes el estado real del pago (ADR-004).
- R6. Un pago aprobado después de liberada su reserva se acepta si hay saldo; si genera excedente, queda en revisión con aviso al dueño.
- R7. La propina va aparte (`payments.propina`): no reduce saldo ni suma puntos. Mercado Pago cobra monto + propina.
- R8. Cobro manual: idempotente, registra quién lo cargó. "Requiere caja abierta" queda diferido mientras caja-diaria está en pausa y vuelve con ella.
- R9. La suma de pagos aprobados nunca supera el total exigible.
- R10. Corregir un cobro manual: lo anula el encargado o el dueño (`payments.void`) con un motivo obligatorio (hasta 500 caracteres); queda auditado. El mozo no anula. Solo se anulan cobros manuales aprobados de una sesión abierta.
- R11. Mesa "pagada": saldo 0, nada en proceso y algo pagado. Sigue abierta por si piden algo más y el mozo la cierra con un toque. Con una reserva activa o un pago en proceso no se puede cerrar la mesa ni aplicar, anular o aprobar un descuento.

## 6. Validaciones
Participantes 2–30; propina ≥ 0 y ≤ 100 % del monto; motivo de anulación 1–500 caracteres.

## 7. Permisos
Comensal con acceso. `payments.register` para los cobros manuales y para fijar o cambiar la división desde el mozo. `payments.void` (nuevo; encargado y dueño, no mozo) para anular un cobro manual. Un rol `encargado` ya guardado en un bar existente no recibe `payments.void` solo: el dueño lo agrega editando el rol.

## 8. Estados y transiciones
Pago: ver pagos-mercadopago; los pagos de sesión suman el estado `annulled` (`approved` → `annulled`, solo cobros manuales, con motivo; no mueve dinero, a diferencia de `refunded`). Mesa "pagada": derivada, no es un estado guardado. Reserva: `activa` → `consumida` | `liberada`.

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

## 14. Decisiones
Decididas por el dueño (26/11/2026):
- Propina: sugeridos 0, 10 y 15 % más monto libre.
- Corregir cobros: el encargado o el dueño, con motivo (`payments.void`).
- Partes iguales: las fija el primero y el resto las ve; se pueden cambiar mientras no se haya pagado ninguna parte.
- Cierre: al llegar el saldo a cero la mesa queda "pagada" y abierta; el mozo la cierra.

Decididas por el equipo:
- Pagos a nivel sesión con cobertura por pedido derivada (ADR-010, enmienda ADR-009).
- R8 "caja abierta" diferido mientras caja-diaria está en pausa.
- Descuentos y cierre de mesa bloqueados con una reserva activa o un pago en proceso.
- El mozo también puede fijar o cambiar la división (`pagosMesa:dividirMesa`, `payments.register`), con las mismas reglas que el comensal.
- La propina de los cobros manuales sigue la misma regla que la de Mercado Pago.
- La anulación es un estado propio (`annulled`), no una devolución.

Pendiente: probar en el celular (comensal, vuelta de Mercado Pago) y en la pantalla del mozo.
