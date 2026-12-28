# pago-por-items

Etapa: 4 · Riesgo: alto

Estado: implementada en la rama `feature/pago-por-items`; probada por el dueño en el celular el 27/11/2026. Decisión de diseño: [ADR-011](../decisiones/ADR-011-pago-por-items.md) (extiende ADR-010).

## 1. Objetivo
Que quien se va antes pague solo lo suyo y la mesa siga abierta para el resto.

## 2. Alcance
- Elegir ítems propios de la cuenta.
- Dividir un ítem compartido entre N participantes.
- Marcar lo pagado para que nadie lo pague de nuevo.
- Personas de la mesa: nombres dentro de la sesión, con ítems asignados a una o varias de ellas.
- Cuenta agrupada por persona, con subtotal.
- Pagar lo de una persona, o ítems y fracciones sueltos, con los mismos medios y propina que pago-en-mesa.

## 3. Fuera de alcance
- Lo cubierto por pago-en-mesa (pagar todo, partes iguales o monto, que siguen funcionando y se pueden mezclar con esta feature).
- Recibo por pago parcial: ya existe (recibo-mesa, ver recibo-pdf §15); R6 de esta feature dejó de estar postergada.

## 4. Requisitos funcionales
- RF1. Seleccionar ítems y fracciones, ver el monto y pagar.
- RF2. Ver qué ítems ya están pagados o en proceso.
- RF3. Cargar la comanda a nombre de una persona y asignar ítems (el mozo, y los comensales desde su celular).
- RF4. Ver la cuenta agrupada por persona, con subtotal.
- RF5. Pagar lo de una persona ("Pago lo de María") por su subtotal.

## 5. Reglas de negocio
- R1. La suma de fracciones asignadas de un ítem nunca supera la cantidad original. Se calcula con enteros exactos (`UNIDAD` = mcm(1..30)), sea cual sea la mezcla de denominadores; quien pide de más recibe CONFLICT.
- R2. El importe de una fracción se calcula con `allocate`, incluido el descuento proporcional del ítem. La fracción que completa el ítem paga exactamente lo que falta, así los importes de un ítem suman su neto.
- R3. Un ítem o fracción en un pago en curso queda reservado y no puede elegirse en otro pago.
- R4. El saldo manda: si antes hubo pagos por monto, el último paga el saldo restante, no la suma de sus ítems. El monto de todo pago es `min(monto de la selección, saldo disponible)`; si el saldo recorta la selección, solo se cubren por ítem las líneas que entran enteras y el resto de la plata es un pago por monto.
- R4b. Con promos, el importe de un ítem o fracción sale del neto con promo: la promo se descuenta primero y el descuento proporcional va sobre ese precio (promos R7). Un ítem cubierto por un pago por ítems conserva su promo aunque después se anule (promos F2).
- R5. Ítems bonificados al anfitrión no se pueden elegir. Todo ítem con neto 0 cuenta como bonificado. El beneficio del anfitrión ya existe (reservas): sus ítems son descuentos del 100 % y caen en esta regla.
- R6. Cada pago parcial tiene su recibo con solo lo que cubrió. **Hecha** (recibo-mesa): cada pago por ítems o por persona emite su recibo, que lo ve solo el celular que pagó. Ver recibo-pdf §15.
- R7. Personas: son etiquetas de la sesión, no cuentas de usuario. Un nombre sin espacios sobrantes, no vacío, de hasta 30 caracteres, único en la sesión sin distinguir mayúsculas. Hasta 30 personas por sesión y nunca más nombres que comensales de la mesa (S12): al pasarse, la mesa rechaza el nombre con un mensaje que pide subir la cantidad de comensales, y el mozo la cambia (mesas-y-sesiones R11); un nombre que ya existe se reutiliza aunque la mesa esté llena. Sin personas, la cuenta se ve igual que antes.
- R8. Asignación: un ítem se asigna a cero o más personas de su sesión. Con varias, se reparte en partes iguales con `allocate` en un orden estable (los centavos suman exacto). Un ítem sin asignar ("De todos") se reparte en partes iguales entre todas las personas y se suma al subtotal de cada una.
- R9. No se puede reasignar un ítem con cobertura reservada o pagada, ni de un pedido ya cubierto: no cambia el monto de nadie a mitad de un pago. Un pago en curso que cubre otros ítems, o por monto, no bloquea.
- R10. La cuenta agrupa por persona, con subtotal y cada ítem pagado o pendiente. No muestra quién pagó (cuenta-en-vivo R3).
- R11. Se puede mezclar con las demás formas (`todo`, `partes`, `monto`): los pagos generales cubren lo que los ítems no cubrieron, del pedido más viejo al más nuevo. La mesa siempre puede volver a "dividir todo en partes iguales entre N".
- R12. Medios y propina como en pago-en-mesa: Mercado Pago, Efectivo o Tarjeta (el pedido de Efectivo o Tarjeta lo confirma el mozo con "Cobrado") y cobro manual del mozo. La propina va aparte: no reduce saldo ni suma puntos. Un pago abierto por comensal, y cierre de la mesa y descuentos bloqueados con una reserva activa, sin cambios.

## 6. Validaciones
- Fracciones de 1/2 a 1/10 (o el ítem entero); al menos un ítem y cada ítem una sola vez. Un ítem es la línea completa, con su cantidad.
- Nombre de persona: 1–30 caracteres, único en la sesión; hasta 30 personas y no más que los comensales de la mesa.
- Partes iguales: de 2 a 30 y no más que los comensales de la mesa (R2 de pago-en-mesa). Las divisiones guardadas antes de esta regla quedan como están.
- Una selección mal formada, un ítem de otra mesa (sin decir nada de él) o un ítem bonificado: INVALID_INPUT.
- Con saldo disponible 0 se rechaza: "La mesa no tiene saldo disponible para pagar."

## 7. Permisos
- Comensal con acceso: crea personas, asigna ítems, cotiza y paga.
- Mozo con `orders.create`: crea personas y asigna ítems, y carga la comanda a nombre de una persona.
- Mozo con `payments.register`: cotiza y cobra por persona o por ítems desde la pantalla de la mesa.

## 8. Estados y transiciones
Cobertura de un ítem o fracción (`itemCoverage`): `reservada` → `pagada`, o `reservada` → `liberada` si el pago falla, se cancela o vence. Un cobro manual anulado pasa `pagada` → `liberada` y el ítem se puede pagar de nuevo. Un pago totalmente devuelto deja de contar su cobertura. Un pago aprobado con la reserva ya liberada se acepta como pago por monto, sin cobertura por ítem.

## 9. Manejo de errores
Ítem tomado por otro mientras elegía: CONFLICT con los ids tomados; la pantalla avisa ("Alguien ya eligió o pagó: …") y los quita de la selección. No cambia nada (ni pago, ni reserva, ni cobertura).

## 10. Criterios de aceptación
Reglas con test; la igualdad de `docs/testing.md` se cumple en todos los escenarios.

## 11. Escenarios de prueba
- Pizza de $9.000 dividida en 4 → 2.250 cada uno; con descuento de 15 %, reparto exacto.
- Dos personas eligen el mismo ítem a la vez → uno lo obtiene.
- Pago por monto y luego por ítems → el último paga el saldo.

## 12. Dependencias
pago-en-mesa, cuenta-en-vivo.

## 13. Riesgos conocidos
Complejidad de interfaz: probar con usuarios mayores en el piloto. La mesa de 10 personas en un celular (~360 px) es el caso difícil; las pantallas se construyeron pero todavía no se probaron en un celular.

## 14. Decisiones
Decididas por el dueño (26/11/2026):
- Qué ven los demás comensales: ítems agrupados por nombre con subtotal, cada uno pagado o pendiente como hoy. No se muestra quién pagó, así se respeta R3 de cuenta-en-vivo.
- Quién asigna: el mozo al cargar la comanda; los comensales también pueden reclamar o compartir ítems desde el teléfono.
- Cómo paga un comensal: las dos cosas, elegir un nombre y pagar su subtotal, o marcar ítems sueltos y fracciones sin usar nombres.
- Ítems sin asignar: se reparten en partes iguales entre todos los nombres de la mesa y se suman al subtotal de cada uno.
- Mezclar formas: se pueden mezclar y el último paga lo que quede ("el saldo manda").
- Recibo: cada pago emite el suyo con lo que cubrió, y al llegar el saldo a cero se emite el de la cuenta completa (recibo-pdf §15).

Decididas por el equipo (ADR-011):
- Personas: etiquetas por sesión, con las reglas de R7. Las crea el mozo o cualquier comensal con acceso válido.
- Un ítem puede tener cero o más personas; la parte de cada una sale de `allocate` en un orden estable.
- Reasignar un ítem con cobertura reservada o pagada se rechaza (R9).
- Bonificado: neto 0 (R5).
- El pago por persona o ítems es una forma nueva del pago de sesión de pago-en-mesa (`persona` e `items`), con una tabla de cobertura por ítem (`itemCoverage`) atada a la reserva. Medios, propina, un pago abierto por acceso, cierre y bloqueo de descuentos, sin cambios.
- Un pago tardío aprobado con la cobertura ya liberada se acepta como pago por monto.
- Take-away y viandas no cambian.

Pantallas (26/11/2026):
- Mozo: al cargar la comanda, chips "A nombre de" que quedan seleccionados para los ítems siguientes; en la pestaña Cuenta, la cuenta agrupada por persona, reasignar ítems y cobrar por persona o por ítems. Antes de cobrar se vuelve a cotizar y, ante un CONFLICT, se quitan los ítems tomados.
- Comensal, Mi mesa: el ticket agrupado por persona; agregar un nombre, elegir "Soy …" (se guarda solo en el dispositivo, nunca se envía como identidad), el desplegable "Dividir por persona" (antes de la cuenta) con todo lo pedido y, al tocar cada ítem, un chip por nombre (se puede marcar más de uno: se divide entre ellos) y "De todos" (sin nombres) para fijar quién lo pidió; la cuenta queda de solo lectura. Al pagar, "Lo de una persona" e "Ítems y fracciones", con aviso cuando el saldo recortó la selección.

API: `personas:crear` y `personas:asignar` (mozo); `personas:crearComensal` y `personas:asignarComensal` (comensal); `comandas:enviar` acepta `persona`; `pagosMesa:cotizar`, `pagar`, `pedirPago` y `cobrarManual` aceptan las formas `persona` e `items`; `pagosMesa:cotizarMesa` (mozo, `payments.register`).

Menores aceptados:
- Un descuento sobre un ítem después de pagado por ítem puede dejar otros ítems mostrados como pagados con saldo 0. No hay cobro de más y la igualdad se cumple. Queda por decidir si ese descuento se bloquea.
- Un remanente de un ítem que no se puede formar con fracciones de 1/2 a 1/10 (por ejemplo, 47/63) se paga con `todo`, `monto` o por persona.
- Si se suma una persona después de pagada o reservada una parte de un ítem sin asignar, las partes restantes son lo que queda: nadie paga de más.
- Un ítem compartido aparece en el grupo de cada persona que lo comparte; quién lo pidió se cambia solo desde "Dividir por persona", donde cada ítem dice "· pidió <nombre>" con quien lo pidió al cargarlo (`orderItems.pedidoPor`, opcional: no cambia al reasignar; los ítems viejos o cargados sin nombre no lo muestran).
- Un ítem "De todos" aparece solo en el grupo "De todos", no en la tarjeta de cada persona; su parte igual sigue sumada al subtotal y a lo que falta de cada una. Una persona sin ítems propios (solo su parte de "De todos") no tiene tarjeta.

Pendiente: probar en el celular (mesa de 10 personas: asignar, agrupar y pagar) y en la pantalla del mozo; recién ahí pasa a `Hecho` en el README de features. El recibo por pago parcial (R6) ya está hecho (recibo-mesa).
