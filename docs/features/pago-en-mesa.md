# pago-en-mesa

Etapa: 4 · Riesgo: alto

## 1. Objetivo
Que la mesa se pague desde el celular, completa, en partes iguales o por monto, sin cobrar de más.

## 2. Alcance
- Pagar todo, partes iguales o un monto, con Mercado Pago.
- Propina opcional: porcentajes sugeridos o monto libre.
- Reservas de saldo durante el pago en curso (`balanceHolds`).
- El comensal elige cómo paga: Mercado Pago, Efectivo o Tarjeta (una sola opción, sin distinguir crédito de débito).
- Cobro en efectivo, tarjeta o transferencia registrado por el mozo.
- Cierre de la mesa cuando el saldo llega a cero.
- Recibo de cada pago y de la cuenta completa (recibo-mesa, ver recibo-pdf §15). Lo ve solo el celular que pagó; el de la cuenta completa, todos los de la sesión.

## 3. Fuera de alcance
Pago por ítems (pago-por-items).

Existía (cuenta-en-vivo, ADR-009): el cobro manual de mesa por el saldo completo, con un pago por pedido y sin `sessionId` en `payments`. Esta feature lo reemplaza con pagos a nivel sesión (ADR-010, que enmienda ADR-009): parciales, por partes o por monto, con reservas de saldo. `comandas:cobrar` delega en el cobro de sesión y "en proceso" de una mesa incluye reservas y pagos en curso. Los pagos de take-away y viandas siguen siendo por pedido.

## 4. Requisitos funcionales
- RF1. Elegir forma, ver el monto calculado, sumar propina y pagar.
- RF2. Ver al instante cuánto falta.
- RF3. El mozo registra cobros manuales.

## 5. Reglas de negocio
- R1. El monto lo calcula el servidor según la forma elegida; el cliente solo elige forma, partes o monto.
- R2. Partes iguales: saldo dividido por participantes con `allocate`; cada parte pagada se descuenta del saldo. La mesa guarda solo cuántas partes son y cuántas se pagaron; cada parte es `allocate(saldo disponible, partes que faltan)`, así las comandas nuevas las absorben las partes restantes. La fija el primero que elige partes iguales ("dividida en 3", "faltan 2 de 3") y se puede cambiar mientras no haya una parte pagada ni en curso. Nunca hay más partes que comensales de la mesa (pago-por-items S12): con 2 comensales solo se divide en 2, y con 1 no hay división ni se ofrece la opción. Si llega más gente, el mozo sube los comensales (mesas-y-sesiones R11) y el límite sube con ellos.
- Sin Mercado Pago configurado, el comensal de la mesa lee "El pago online no está disponible por ahora. Pedile al mozo para pagar en la mesa." (no el texto de take-away "pagar al retirar").
- R3. Un monto libre debe ser > 0 y ≤ saldo disponible (saldo − reservas activas).
- R4. Iniciar un pago crea una reserva de saldo; dos pagos simultáneos nunca reservan más que el saldo.
- R5. Una reserva no se libera por tiempo sin consultar antes el estado real del pago (ADR-004). En una mesa, un pago de Mercado Pago sin terminar dura 15 minutos (take-away y viandas siguen con 30).
- R6. Un pago aprobado después de liberada su reserva se acepta si hay saldo; si genera excedente, queda en revisión con aviso al dueño.
- R7. La propina va aparte (`payments.propina`): no reduce saldo ni suma puntos. Mercado Pago cobra monto + propina.
- R8. Cobro manual: idempotente, registra quién lo cargó. "Requiere caja abierta" queda diferido mientras caja-diaria está en pausa y vuelve con ella.
- R9. La suma de pagos aprobados nunca supera el total exigible.
- R10. Corregir un cobro manual: lo anula el encargado o el dueño (`payments.void`) con un motivo obligatorio (hasta 500 caracteres); queda auditado. El mozo no anula. Solo se anulan cobros manuales aprobados de una sesión abierta.
- R12. Pedido de pago en efectivo o tarjeta: el comensal elige forma, monto y propina como con Mercado Pago, pero en vez de pagar online crea un pedido que espera al mozo. El monto queda reservado (R4) y no se libera por tiempo, así no se cobra doble. El pedido sigue hasta que el mozo toca "Cobrado" (queda un cobro aprobado y se consume la reserva) o alguien lo cancela (el comensal o el mozo; se libera la reserva). Cada comensal tiene un solo pedido abierto a la vez. Un pedido pendiente no se puede anular (R10): se cancela.
- R13. Pago pendiente de Mercado Pago (S19): lo puede cancelar el comensal que lo inició o el mozo (`payments.register`). Primero se cancela la orden en Mercado Pago y se lee su estado real; si Mercado Pago ya cobró, la cancelación se rechaza con un mensaje claro y el pago se aprueba por el camino normal (nunca se pierde un cobro real). Recién con la orden cancelada el pago pasa a `cancelled`, se libera la reserva y se devuelve la parte si lo era. Cancelar no mueve plata. Cada comensal tiene un solo pago abierto de cualquier tipo: tocar Pagar de nuevo con un pago de Mercado Pago propio abierto devuelve ese mismo pago (mismo checkout), sin importar la clave ni el monto; para cambiar el monto se cancela primero. Un pedido de efectivo o tarjeta propio pendiente bloquea Pagar con Mercado Pago y al revés.
- R11. Mesa "pagada": saldo 0, nada en proceso y algo pagado. Sigue abierta por si piden algo más y el mozo la cierra con un toque. Con una reserva activa o un pago en proceso no se puede cerrar la mesa ni aplicar, anular o aprobar un descuento.

## 6. Validaciones
Participantes de 2 a 30 y nunca más que los comensales de la mesa ("La mesa tiene 2 comensales: se puede dividir en 2 como máximo."; con 1 comensal, "La mesa tiene 1 comensal: no se puede dividir."); propina ≥ 0 y ≤ 100 % del monto; motivo de anulación 1–500 caracteres.

## 7. Permisos
Comensal con acceso. `payments.register` para los cobros manuales y para fijar o cambiar la división desde el mozo. `payments.void` (nuevo; encargado y dueño, no mozo) para anular un cobro manual. Un rol `encargado` ya guardado en un bar existente no recibe `payments.void` solo: el dueño lo agrega editando el rol.

## 8. Estados y transiciones
Pago: ver pagos-mercadopago; los pagos de sesión suman el estado `annulled` (`approved` → `annulled`, solo cobros manuales, con motivo; no mueve dinero, a diferencia de `refunded`). Mesa "pagada": derivada, no es un estado guardado. Reserva: `activa` → `consumida` | `liberada`.

## 9. Manejo de errores
Saldo cambió mientras elegía: se recalcula y se pide confirmar el nuevo monto.

## 10. Criterios de aceptación
Reglas con test; pruebas financieras de `docs/testing.md` en verde.

## 11. Escenarios de prueba
- Tocar Pagar por accidente, volver de Mercado Pago y cancelar → se cancela en Mercado Pago, se libera el monto.
- Cancelar un pago que Mercado Pago ya cobró → se rechaza y el pago queda aprobado.
- Tocar Pagar otra vez con un pago abierto → es el mismo pago, no una segunda orden.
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

Pantallas (L12-L14, 26/11/2026):
- Comensal: al pagar elige Mercado Pago, Efectivo o Tarjeta. Con Efectivo o Tarjeta ve "esperando al mozo" con el monto y un botón Cancelar.
- Mozo, aviso: llega como un llamado de la mesa, "Quiere pagar con efectivo: $ X", con "Voy" (ver llamar-mozo) y un atajo "Ir a la cuenta".
- Mozo, Cuenta: arriba de todo, la sección "Quieren pagar" lista cada pedido con medio, monto, propina, total y hora, un botón grande "Cobrado" (idempotente; el doble toque cobra una sola vez) y "Cancelar". En "Cobros registrados" un pedido pendiente se ve distinto ("Esperando cobro", borde punteado) y no ofrece "Anular".
- Cobro manual del mozo: medios Efectivo, Tarjeta y Transferencia.
- Pantalla en el celular (~360 px): como mucho 2 botones de opción por fila (medio y forma apilados a ancho completo, propina de a 2), zonas táctiles de al menos 44 px de alto, separación cómoda y la acción principal a ancho completo.
- Atajo `?pestana=cuenta`: la pantalla de la mesa del mozo (`/mozo/mesa/<id>`) abre directo en la pestaña Cuenta.

API (T7): `pagosMesa:pedirPago` y `pagosMesa:cancelarMiPedido` (comensal); `pagosMesa:confirmarPedido` y `pagosMesa:cancelarPedido` (`payments.register`); `pagosMesa:cobrarManual` acepta `tarjeta`.

Pago pendiente de Mercado Pago (T10, S19, L15-L16, 26/11/2026):
- Decididas por el dueño: lo puede cancelar el comensal o el mozo ("El mozo también"; cancelar no mueve plata y, si Mercado Pago ya cobró, se rechaza); un pago de mesa sin terminar queda reservado 15 minutos y se consulta a Mercado Pago antes de liberar.
- Comensal: al volver o recargar, si tiene un pago abierto (el servidor lo informa en `pagosMesa:estado.pagosMp`, no solo el dispositivo) ve "Tenés un pago pendiente con Mercado Pago" con "Seguir con el pago" (el mismo link) y "Cancelar pago"; mientras está abierto Pagar queda reemplazado por eso. Procesándose no se puede cancelar.
- Mozo, Cuenta: sección "Pagos con Mercado Pago pendientes" (comensal, hora, monto) con "Cancelar pago", separada de "Quieren pagar"; no hay "Cobrado" para Mercado Pago.
- API: `pagosMesa:cancelarMiPagoMp` (comensal) y `pagosMesa:cancelarPagoMp` (`payments.register`) devuelven `{ pagoId, estado, yaCancelado, solicitada }`; `solicitada` es que la orden se está cancelando en Mercado Pago y el resultado se ve en el estado del pago.

Pendiente: probar en el celular (comensal, vuelta de Mercado Pago) y en la pantalla del mozo.

Mozo, cobro rápido (`components/cuenta/cobro-rapido.tsx`): tres botones con el total, uno por medio, y una confirmación. Si el saldo cambió entre el toque y la confirmación, muestra el monto nuevo y pide confirmar otra vez. Dividir, propina, monto, persona e ítems están en "Dividir, propina u otro monto".
