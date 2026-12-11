# ADR-013: Promos, motor puro, sin acumulación y 2x1 por unidades

Estado: aceptada, 30/11/2026. Decisiones del dueño: L2 de `odd/tasks/promos.md`; del agente: L3 (el dueño puede cambiarlas). Alcance de esta etapa (T1): modelo, motor y panel de datos. Aplicar promos a los pedidos es T2.

## Contexto
promos (docs/features/promos.md) aplica descuentos automáticos por día, horario y producto, solo en mesa (pedido del comensal y comanda del mozo). El riesgo es regalar producto sin verlo (dinero mal calculado sin error visible), así que la regla de precio tiene que ser una función pura y testeable (R1).

## Problema
1. Dónde y cómo se decide qué promo gana, con qué reloj.
2. Qué pasa cuando hay varias promos, y cuando además hay un descuento puntual del personal.
3. Cómo se aparea un 2x1 y cómo se cuenta el tope de usos.
4. Cómo evitar que un mal armado regale producto.

## Decisión
**Motor puro (`convex/_lib/promos.ts`).** `evaluarPromo` no lee la base: recibe las promos candidatas, el ítem (producto, categoría, precio unitario, cantidad), el instante de carga, la zona horaria del bar y las unidades previas de ese producto que un 2x1 ya contó. Devuelve la promo ganadora con el descuento de cada unidad, o `null`. Los pedidos (T2) leen y escriben; el motor decide.

**Hora del bar.** Día de la semana, ventana horaria y vigencia se evalúan en `configuracion.zonaHoraria` con `wallClock` de `_lib/tiempo.ts`, al momento de cargar el ítem (R3). El día es el día calendario del bar (no se corre con `cierreDia`). La vigencia es `AAAA-MM-DD` desde/hasta, ambos días incluidos. La ventana es por minuto y el extremo final es inclusivo (L3e): 20:00–23:00 aplica de 20:00:00 a 23:00:59, a las 22:59 aplica y a las 23:01 no. La ventana no cruza la medianoche (`horaDesde` < `horaHasta`); una promo de madrugada se carga como dos.

**Sin acumulación (S3, L3a/b).** Nunca se combinan dos promos; no existe `acumulable`. Entre las aplicables gana la de mayor beneficio en dinero sobre ese ítem (suma del descuento de todas sus unidades, ya con el tope de usos). Empate: la más antigua (`creadoEn`) y, si coincide, el id menor, así el resultado no depende del orden de lectura. Solo compiten las `activa`, dentro de su franja, con usos disponibles y con beneficio mayor a 0.

**Con el descuento del personal (S4).** La promo se aplica primero; el descuento puntual va sobre el precio con promo. `componerConDescuento` calcula el descuento del personal con `montoDescuento` (`_lib/totales.ts`, redondeo al centavo más cercano) sobre el subtotal ya promocionado, topeado en lo que queda. Así se reusa el redondeo de descuentos-puntuales. Un ítem con la bonificación 100 % del anfitrión no recibe promo (S10): `itemSinPromo` lo detecta en los descuentos `aplicado` de origen `anfitrion` y el motor acepta `bonificadoAnfitrion` (L3f: el ítem devuelve su uso).

**2x1 (S6, L3c).** Mismo producto: de cada 2 unidades, la segunda es gratis. Dentro de un ítem de `cantidad` n, con `previas` unidades ya contadas en la sesión, es gratis la unidad cuyo número (previas + k + 1) es par. Una sola unidad sin par no tiene promo. Anular una unidad y recontar el par es responsabilidad de T2, que ya tiene la sesión.

**Tope en unidades (S8, L3d).** `limiteUsos` cuenta unidades bonificadas en toda la vigencia (una unidad con descuento o una gratis cuenta 1). `usosUsados` es un contador guardado en la promo (T2 lo incrementa de forma atómica en la misma mutation que crea el ítem). Con tope alcanzado no aplica; con tope parcial se bonifican solo las unidades que quedan, las primeras primero, y el beneficio comparado es el real.

**Dinero.** Centavos enteros, igual que los precios. `porcentaje` 1–100 (redondeo al centavo más cercano, por unidad), `monto` es lo que se descuenta de cada unidad (nunca más que su precio), `dosPorUno` guarda `valor` 0.

**Panel (`convex/promos.ts`, permiso `promos.manage`).** **Guardar activa (L10, L11a):** `crear` guarda la promo `activa` y programa su `vencida` automática; no hay paso de activar. Una promo cuya vigencia ya terminó no se crea (`CONFLICT`). Transiciones (S11): `activa` → `pausada` ↔ `activa`; `activa` → `vencida`; el resto devuelve `INVALID_TRANSITION`. `actualizar` conserva el estado (una `pausada` sigue `pausada`). `borrador` queda en el validador del esquema solo para filas heredadas y nada lo produce: guardar un `borrador` (`actualizar`) lo pasa a `activa`, y `cambiarEstado` todavía permite `borrador` → `activa` para esas filas. No se reanuda ni activa una promo cuya vigencia ya terminó (`CONFLICT`) y una `vencida` no se edita. Validaciones: nombre, porcentaje 1–100, monto entero positivo, productos/categorías existentes, fechas válidas con vigencia coherente, días 0–6, horario coherente y tope entero positivo. **Aviso al guardar**: `superpuesta` (otra promo no vencida comparte producto, día, horario y vigencia) y `regala` (una unidad queda en 0); se devuelven pero no bloquean. **Vista previa** (`vistaPreviaPromo`): precio de una y de dos unidades con y sin promo por cada producto alcanzado, y los mismos avisos, sin guardar.

**Vencida automática.** Al crear (o reanudar, o al cambiar `vigenciaHasta` de una activa) se programa `promos:vencer` para la medianoche del bar posterior al último día, como `reservas:vencer`; si la vigencia se extendió, espera al nuevo fin. El motor ignora una promo fuera de vigencia, así que el cron solo mantiene verdadero el estado guardado. Una promo vencida no altera pedidos donde ya se aplicó (R4): T2 guarda un snapshot en el ítem.

## Alternativas descartadas
- Acumular promos o con el descuento del personal sobre el precio de lista: el dueño pidió que nunca se acumulen entre sí y que el descuento vaya sobre el precio con promo (L2).
- Beneficio por porcentaje en vez de dinero: un monto fijo puede ganarle a un porcentaje con otro precio; se compara dinero (L3b).
- Cron que barre vencidas: se prefirió una función programada por promo, exacta y sin barrer filas.

## Consecuencias
- T2 evalúa el motor en cada carga de ítem de mesa, guarda el snapshot y suma `usosUsados` en la misma transacción.
- Auditoría: crear, editar y cada cambio de estado escriben una fila en `auditLog` en la misma transacción (`promos.create`, `promos.update`, `promos.activate`, `promos.pause`, `promos.resume`, `promos.expire`, `promos.delete`, entidad `promos`, con `antes` y `después`). El vencimiento automático escribe `promos.expire` sin actor.

## T2: aplicar al cargar el ítem (mesa)
- **Dónde.** `_lib/promosPedido.ts` rodea al motor con lectura y escritura. `comandas:enviar` (comanda del mozo) y `orders:agregarItems` sobre un pedido con sesión de mesa evalúan las promos activas con la hora de carga y la zona del bar. Take-away, viandas y un pedido de mesa sin sesión nunca llaman al módulo, así que nunca reciben promo (S5). El pedido propio del comensal en mesa todavía no existe como camino de escritura: cuando exista, debe usar `aplicarPromosMesa`.
- **Snapshot (S9, R4).** `orderItems.promo` guarda `promoId`, nombre, tipo, valor, el descuento de cada unidad y el total. Una promo que después vence, se pausa o cambia no altera el ítem. El precio con promo es `subtotal - promo.descuentoTotal` (`subtotalConPromo`, que usa `componerConDescuento`).
- **Tope (S8).** `usosUsados` suma las unidades bonificadas en la misma mutation que crea el ítem; nunca se bonifica por encima del tope. Anular un ítem (o cancelar el pedido) devuelve sus unidades.
- **2x1 (S6).** Cada ítem guarda en `promosDosPorUno` las promos 2x1 que lo contaron aunque su unidad no tuviera par todavía; así un pedido posterior del mismo producto en la sesión completa el par. Las unidades se numeran por orden de carga (`_creationTime`). Anular una unidad recalcula (`recontarDosPorUno`): la unidad gratis se mueve o desaparece y `usosUsados` acompaña. No se toca un ítem ya cobrado, cubierto por un pago por ítems o con otra promo ganadora; ese ítem igual cuenta como unidad.
- **Anfitrión (S10, L3f).** `descuentos:aplicarAnfitrion` quita la promo y el conteo 2x1 de los ítems marcados, devuelve sus usos y recalcula los pares de la mesa. El 100 % queda sobre el precio de lista. Si ese descuento se anula después, la promo no se restituye.
- **Totales (S4).** `descuentoPorItem` toma como base el precio con promo, y la cuenta suma el dinero de la promo al `descuento` de cada ítem y a `descuentos`, con `promo` como detalle (solo en ítems con promo). Cuenta, pago por ítems o persona, cobro de la mesa, Mercado Pago y `orders:obtener` salen de esas mismas cifras. La cuenta del comensal (`mesas:cuenta`) lleva el descuento pero no el campo `promo` (S12). Los recibos hoy solo existen para take-away y viandas, que no tienen promo; `lineasDelPedido` ya usa el precio con promo por si mesa los emite.

## T2: recontar tras anular usa los snapshots (R4)
- `recontarDosPorUno` solo recalcula la **paridad** del 2x1 entre las unidades cargadas bajo esa promo (las que traen su id en `promosDosPorUno`), con los valores guardados en los snapshots (`nombre`, tipo `dosPorUno`, valor 0, tomados de cualquier ítem de la sesión que los tenga, anulado o no). Nunca lee el `tipo`, `valor`, `alcance`, `estado` ni la franja actuales de la promo, no la agrega a un ítem que no la tenía y no refresca el `nombre`/`valor` guardado. Si ningún ítem de la sesión conserva un snapshot, la unidad no puede pasar a gratis.
- **Promo que ya no está `activa` al anular** (pausada, vencida o editada): la paridad igual se recalcula entre las unidades cargadas, porque refleja lo que se cargó; la promo nunca se vuelve a evaluar. `usosUsados` queda entre 0 y `limiteUsos` (solo sube si quedan usos).
- Menores aceptados: anular después el descuento del anfitrión no restituye la promo (F3); los ítems cubiertos por un pago por ítems conservan su promo y no se recalculan (F2, comportamiento previo).

## Borrado lógico (S14, L10, L11b)
- `promos:eliminar` (`promos.manage`) funciona en cualquier estado: marca la promo con `eliminada: true`, `eliminadaEn` y `eliminadaPor` y escribe `promos.delete` con `antes`. La fila no se borra: los snapshots y `usosUsados` de los ítems que ya la tienen siguen teniendo a qué apuntar (R4).
- Una borrada no existe para el panel (`listar`, `obtener` y `vistaPreviaPromo`/avisos de superposición, que no la cuentan), para el motor (`aplicarPromosMesa` no la considera candidata) ni para Hoy (`promosPublicas:vigentes`). Editar, cambiar de estado o borrar de nuevo devuelve `NOT_FOUND`.
- El `promos:vencer` ya programado no se cancela: al correr ve `eliminada` y no hace nada (ni cambia el estado ni audita).
- Lo ya cargado no cambia. Anular un ítem o cancelar un pedido después de borrar la promo sigue devolviendo sus usos y recontando el 2x1 desde los snapshots (la fila existe, así que nada se rompe).
- Descartado: borrar la fila (dejaría snapshots huérfanos y sin historia de usos) y exigir motivo (no es una operación sobre dinero ya cobrado).

## promo-libre: el tipo `libre` (monto fijo por persona)
Decisiones del dueño: L2 y L4 de `odd/tasks/promo-libre.md`; del agente: L3.
- **Tipo.** `promos.tipo` suma `libre`: `valor` es el monto fijo **por persona** (centavos enteros > 0), `alcance` es `producto` o `categoria` (nunca `cuenta`), con vigencia, días y franja como las demás y **sin tope de usos** (`limiteUsos` se rechaza con mensaje claro). La validación vive en `validarPromo` y la usan `crear`, `actualizar` y la vista previa. Una libre no genera avisos `regala` ni `superpuesta`: no compite en el motor.
- **El motor automático nunca la aplica.** `evaluarPromo` ignora el tipo `libre` y `aplicarPromosMesa` ni la lee como candidata. Un producto elegible cargado a precio normal conserva las reglas de siempre, incluida cualquier otra promo automática (L3e).
- **Cargar la libre (S3, L3b).** `comandas:enviar` y `orders:agregarItems` (solo mesa, canal del mozo: S4) reciben `libres: [{ promoId, cantidad }]` (en `enviar`, con `persona` opcional). Cada entrada crea un ítem a `valor` con `cantidad` = personas, sin `productId` (no es un producto de la carta), sin sector y nacido `entregado` (no hay nada que preparar). Lleva `libre: { promoId, nombre, rol: "cobro" }` y se asigna a personas como cualquier ítem. Una comanda puede tener solo libres.
- **Por la libre (S2, L3c).** Un ítem con `porLaLibre: true` sale a `precioUnitario` 0 con el snapshot `libre: { promoId, nombre, rol: "porLaLibre" }` (R4: la promo cambiando o venciendo después no lo altera). No recibe ninguna otra promo ni cuenta para pares 2x1 (L3d). Los descuentos puntuales del personal siguen aplicando al ítem de la libre. Sin tope por mesa mientras dure la franja (S5, L3f).
- **Rechazos (CONFLICT, antes de escribir nada).** La mesa no tiene ítem de libre vivo; el producto no entra en la libre; la libre no está `activa` (pausada, vencida o borrada); la franja terminó (L3g: lo ya cargado conserva sus precios). La libre que cubre el producto se toma de los ítems de libre vivos de la sesión o de la misma comanda. Como la comprobación ocurre antes del primer `insert` y del `usosUsados`, un rechazo no cambia ítems, cuenta ni contadores (la libre no suma `usosUsados`).
- **Anular la libre (L3h, confirmado en L4).** `orders:anularItem` y `orders:cancelar` rechazan con CONFLICT anular el último ítem de libre de una promo mientras la mesa conserva ítems por la libre de esa promo sin anular; hay que anular primero esos ítems. Se descartó recalcularlos a precio normal. El cierre automático de la mesa no pasa por esta regla: solo anula lo pendiente de cocina y el ítem de la libre (ya `entregado`) queda cobrado.
- **Auditoría.** Crear, editar, cambiar de estado y borrar una libre usan los `promos.*` existentes. Cargar ítems de mesa no se audita hoy (tampoco con promo): el snapshot `libre` del ítem es el rastro, y anular sigue auditando `orderItems.void`.
