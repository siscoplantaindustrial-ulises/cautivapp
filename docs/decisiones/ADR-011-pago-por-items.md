# ADR-011: Pago por personas e ítems, con cobertura por ítem

Estado: aceptada, 26/11/2026. Extiende ADR-010 (no lo reemplaza).

## Contexto
pago-en-mesa (ADR-010) deja pagar la mesa completa, en partes iguales o por monto, siempre a nivel sesión: el monto sale del saldo y la cobertura de cada pedido se deriva del más viejo al más nuevo. pago-por-items necesita que alguien que se va antes pague "lo suyo": el subtotal de una persona (T1) o ítems y fracciones sueltos ("1/2 pizza, 1 cerveza"), sin cerrar la mesa y sin que dos personas paguen lo mismo.

## Problema
Un pago por ítems tiene que **recordar qué ítems cubrió** (para que nadie los pague de nuevo y para mostrarlos pagados o en proceso), con el mismo ciclo de vida que el pago y su reserva, sin romper la igualdad `consumo − descuentos = cobrado − devuelto + en proceso + saldo`, el "nunca cobrar de más" (R9) ni los pagos por monto que ya existen.

## Alternativas
1. Guardar el ítem y la fracción en `balanceHolds` o en `payments`: una reserva puede cubrir varios ítems, y las filas de `payments` se leen por pedido en conciliación y devoluciones.
2. Una tabla de cobertura por ítem, atada a la reserva (recomendada).
3. Derivar la cobertura por ítem como la de por pedido: imposible, porque una persona elige qué ítems paga y no hay un orden.

## Decisión
Alternativa 2, decisión del agente (L4 de pago-por-items).

**Formas.** Junto a `todo`, `partes` y `monto` hay dos formas nuevas, en todos los lugares donde hoy se acepta una forma (`pagosMesa:cotizar`, `pagar`, `pedirPago`, `cobrarManual`; `confirmarPedido` no la recibe, confirma lo que el pedido reservó):
- `persona` `{ personaId }`: paga lo que esa persona todavía debe de `porPersona` (T1), con su parte de los ítems sin asignar.
- `items` `{ seleccion: [{ itemId, numerador, denominador }] }`: denominador 1 (ítem entero, numerador 1) o 2 a 10 con numerador de 1 a denominador; al menos un ítem y cada ítem una sola vez. Un ítem es la línea completa (con su cantidad).

**Tabla `itemCoverage`** (una fila por ítem y reserva): `holdId`, `paymentId`, `itemId`, `numerador`/`denominador`, `unidades`, `monto`, `personaId` opcional y `estado`: `reservada` → `pagada` | `liberada`. Se crea en `reservarPago`, en la misma mutation que la reserva, y la mueve el ciclo de la reserva, así que el efectivo, la tarjeta, Mercado Pago y el cobro manual quedan cubiertos sin código propio por medio:
- `consumirReserva` (pago aprobado, "Cobrado", cobro manual) → `pagada`.
- `liberarReserva` (rechazado, vencido tras consultar a Mercado Pago, cancelado, pedido cancelado, conciliación) → `liberada`.
- `anular` (cobro manual aprobado): `pagada` → `liberada`, el ítem se puede pagar de nuevo.
- Un pago totalmente devuelto (`refunded`) deja de contar sus filas: el ítem vuelve a estar libre. Una devolución parcial deja la cobertura y sube el saldo.

**R1, unidades exactas.** Un ítem tiene `UNIDAD` = mcm(1..30) = 2.329.089.562.800 unidades. Cualquier fracción 1/2..1/10 y cualquier parte 1/m (m ≤ 30 personas) es un número entero de unidades, así que la suma de lo reservado y lo pagado de un ítem nunca supera `UNIDAD` con aritmética entera, sea cual sea la mezcla de denominadores. Quien pide de más recibe CONFLICT.

**R2, importes exactos.** Sobre el neto del ítem (con su descuento):
- Si el ítem ya está cubierto hasta un múltiplo de 1/d y se pide n/d: se toman las siguientes n partes de `allocate(neto, d partes iguales)`, así la pizza de $ 9.000 en 4 paga 2.250 cada una, y con 15 % de descuento los cuartos de un ítem de $ 1.275 son los mismos centavos que `allocate` reparte (los centavos sobrantes van a las primeras partes).
- Cualquier otra posición (mezcla 1/2 + 1/3): diferencia de acumulados (`allocate` de partes iguales con denominador ≤ 30; si no, mayor resto sobre [k, UNIDAD − k]).
- La fracción que **completa** el ítem paga exactamente lo que falta (`neto − lo ya cubierto`): los importes de un ítem siempre suman su neto (1/2 + 1/3 + 1/6 = 450.000 + 300.000 + 150.000).
- Por persona: el importe es su parte de `porPersona` (el mismo que muestra T1), con la misma regla de completar; si queda menos de 1/m del ítem toma lo que queda.

**S6, concurrencia.** Convex serializa las mutations: la segunda que elige un ítem ya reservado o pagado falla con `CONFLICT` y `{ code, message, itemIds }`, con los ids tomados para que la pantalla avise y los quite de la selección (§9). No cambia nada (ni pago, ni reserva, ni cobertura). Un ítem anulado de la mesa se informa igual. `INVALID_INPUT` para una selección mal formada, un ítem de otra mesa (sin decir nada de él) y un ítem **bonificado** (neto 0, S8).

**S7, "el saldo manda".** El monto de todo pago es `min(monto de la selección, saldo disponible)` (saldo menos reservas activas). Si el saldo recorta la selección, el pago cobra el saldo y solo cubre por ítem las líneas que entran enteras, en el orden elegido; el resto de la plata es un pago por monto. Con saldo disponible 0 se rechaza ("La mesa no tiene saldo disponible para pagar."). Así la suma de pagos nunca supera el total (R9) y "pago por monto y luego por ítems" termina con el último pagando el saldo. `todo`, `partes` y `monto` no cambian: `partes` sigue siendo `allocate(saldo disponible, partes que faltan)`. Una parte recortada por ítems no avanza la división (la reserva no es una parte).

**Cómo se combinan en la cuenta.** La igualdad no depende de esto (el saldo sale de lo cobrado). Para mostrar `pagado`:
- Ítem: `pagado` si su cobertura pagada llega a `UNIDAD`, o si su pedido está cubierto. `enProceso` mientras haya unidades reservadas. Además `itemId`, `falta` (importe que queda por ítems) y `libre` (fracción reducida todavía elegible, 0/1 si no hay).
- Pedido: los pagos generales cubren lo que los ítems **no** cubrieron. El fondo es `cobrado − devuelto de sesión − cobertura pagada de ítems vivos`, y se reparte del pedido más viejo al más nuevo sobre lo que cada pedido todavía debe después de su cobertura por ítem. Un pedido está pagado si lo propio + lo de sus ítems + su parte del fondo llega a su total. Lo pagado por un ítem que después se anuló vuelve al fondo; un fondo negativo (devolución parcial de un pago con ítems) suma al saldo del último pedido, así la suma por pedido sigue igualando la del saldo de la sesión.
- Persona (`porPersona`): `falta` por ítem y total: 0 si el ítem está pagado, si su propia parte ya tiene un pago (reservado o pagado) o es bonificado; si no, `min(su parte, lo que queda del ítem)`.
- Los ítems cubiertos por completo, de cualquiera de las dos maneras, no se pueden elegir.

**S3 refinado.** `personas:asignar`/`asignarComensal` solo se rechazan si el ítem tiene cobertura reservada o pagada (mensajes "tiene un pago en curso" / "ya está pagado, total o parcialmente") o su pedido está cubierto. Un pago en curso que cubre otros ítems, o por monto, ya no bloquea.

**S9, S10.** Propina aparte, un pago abierto por acceso, selector de medio, "Cobrado" del mozo, cierre y bloqueo de descuentos con reserva activa: sin cambios (la reserva por ítems es una reserva más). Sin recibo (S10).

**Pago tardío (R6).** Si el pago aprobado llega con la reserva ya liberada, su cobertura ya está `liberada` y no se reactiva: se acepta como un pago por monto sin cobertura por ítem (otra persona pudo haber tomado esos ítems). Si deja la mesa con saldo negativo queda en revisión (`pago_duplicado`, "pago tardío con excedente en la mesa"), igual que en ADR-010.

## Consecuencias
- Cambio de esquema aditivo: una tabla nueva y ningún campo obligatorio; las filas existentes siguen siendo válidas. Take-away y viandas (`pagosOrden`, `cobros`, `totales`) no cambian.
- La cuenta suma al ítem `enProceso`, `itemId`, `falta` y `libre` (opcionales en el tipo para no romper quien arma una cuenta a mano) y a cada persona `falta`. Nunca expone quién pagó, el pago ni el acceso (cuenta-en-vivo R3).
- `cotizar` devuelve, solo para las formas nuevas, `items` (lo que cubre cada línea) y `recortado`; la forma de las demás no cambia.
- Un remanente de un ítem que no se puede formar con fracciones de 1/2 a 1/10 (por ejemplo 47/63 después de 1/7 y 1/9) se paga con `todo`, `monto` o por persona.
- Si se suma una persona después de que se pagó o reservó una parte de un ítem sin asignar, las partes restantes son lo que queda (nadie paga de más).
- Los descuentos (`descuentos.ts`, fuera de esta tarea) siguen decidiendo "pagado" por pedido: un descuento sobre un ítem con cobertura por ítem pero de un pedido no cubierto por completo no se bloquea; el neto baja y el excedente queda como crédito (saldo negativo), la igualdad se mantiene. Pendiente decidir si se bloquea.
- Alternativa descartada: reactivar la cobertura de un pago tardío; podría superar 1 si otra persona ya tomó el ítem.
