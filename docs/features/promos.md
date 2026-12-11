# promos

Etapa: 5 · Riesgo: alto

## 1. Objetivo
Promociones automáticas por día, horario y producto, calculadas en el servidor.

## 2. Alcance
- Promo: nombre, tipo (porcentaje, monto, 2x1, libre), valor, alcance (producto, categoría, cuenta), vigencia, días, horario y límite de usos. Sin campo `acumulable` (las promos nunca se acumulan entre sí, ver R2) y sin canales: la promo siempre es del canal mesa (R6).
- Aplicación automática al cargar un ítem en una mesa (comanda del mozo). Se guarda en el ítem y la cuenta la suma.
- La libre (promo-libre): un monto fijo por persona para los productos o categorías que entran en ella, por ejemplo "pizza libre". Es opt-in: el mozo carga la libre (una vez por persona) y marca "va por la libre" en cada producto elegible que se come dentro de la promo; ese producto sale a $0. Un producto elegible sin marcar se carga a su precio de carta, así quien pide una sola pizza paga lo que vale. La libre no tiene límite de usos y solo la carga el mozo.
- Promos vigentes del día en la pantalla Hoy del comensal, incluida la libre con su monto por persona ("$ 15.000 por persona"); Hoy solo informa, el comensal no puede cargarla. No hay una pantalla Promos aparte. El 2x1 se lee igual en cada lugar donde aparece (panel, comanda del mozo, Hoy y cuenta; ver R12).

## 3. Fuera de alcance
Cupones de código público. Take-away y viandas (nunca reciben promo, tampoco la libre). Que el comensal cargue la libre (solo el mozo, S4). Un tope de la libre por persona (S5) y cobrarla por mesa (S3). Cambios a los tipos porcentaje, monto y 2x1. Una pantalla Promos del comensal y rótulos de promo en la carta. Que el comensal vea qué promo recibió cada ítem de su cuenta: ve una línea por promo con su total (R13), nunca la promo por ítem.

## 4. Requisitos funcionales
- RF1. CRUD de promos en el panel.
- RF2. Ver qué promo se aplicó en cada ítem (el personal; el comensal no).
- RF3. Ver cada promo aplicada como una línea propia en la cuenta, la del mozo y la del comensal (R13).
- RF4. Avisar al mozo, al cargar, qué productos tienen un 2x1 que se aplicaría a lo que carga en ese momento (R12).

## 5. Reglas de negocio
- R1. El motor corre en el servidor y es una función pura testeable (`convex/_lib/promos.ts`).
- R2. Las promos nunca se acumulan entre sí. Si hay varias aplicables a un ítem, gana la de mayor beneficio para el cliente: el mayor descuento en dinero sobre ese ítem (decisión del dueño). Empate: la más antigua.
- R3. Se evalúa con el horario del bar al momento de cargar el ítem. El extremo final de la franja es inclusivo al minuto: 20 a 23 h aplica de 20:00 a 23:00:59, a las 22:59 aplica y a las 23:01 no. La franja no cruza la medianoche: una promo de madrugada se carga como dos.
- R4. Una promo vencida no altera pedidos donde ya se aplicó: el ítem guarda una foto (snapshot) de la promo. Pausarla, vencerla, editarla o borrarla después no cambia lo ya cargado.
- R5. Ítems del anfitrión bonificados no reciben promos. El beneficio del anfitrión ya existe (reservas, descuento del 100 % por ítem con `origen: anfitrion`): al aplicarlo, el ítem pierde su promo, devuelve su uso y se recalculan los pares del 2x1 de la mesa. El 100 % queda sobre el precio de lista.
- R6. Solo canal mesa (decisión del dueño): el pedido del comensal en mesa y la comanda del mozo. Take-away, viandas y un pedido de mesa sin sesión nunca llaman al motor.
- R7. Con el descuento puntual del personal se acumulan (decisión del dueño): primero la promo, y el descuento va sobre el precio con promo, con el redondeo de descuentos-puntuales y topeado en lo que queda. La cuenta, el pago por ítems, el cobro de la mesa, Mercado Pago y `orders:obtener` usan esas mismas cifras.
- R8. 2x1 (decisión del dueño): mismo producto, de cada 2 unidades la segunda es gratis. Las unidades se numeran por orden de carga dentro de la sesión de mesa; una unidad sola no tiene promo hasta que un pedido posterior del mismo producto completa el par. Anular una unidad recuenta los pares **desde las fotos guardadas** (nunca vuelve a leer la promo actual): la unidad gratis se mueve o desaparece y los usos acompañan. El recuento corre aunque la promo ya esté pausada, vencida, editada o borrada.
- R9. Límite de usos (decisión del dueño): cuenta unidades bonificadas en toda la vigencia (una unidad con descuento o una gratis cuenta 1). Al llegar al tope deja de aplicar; con tope parcial se bonifican solo las unidades que quedan. El contador se actualiza en la misma operación que crea, anula o cancela el ítem, o aplica el beneficio del anfitrión.
- R10. Alcance "cuenta": se aplica a cada ítem que se carga dentro de la franja, como las demás (no es un descuento sobre el total).
- R11. Redondeo por unidad: 50 % de 3 × 1001 son 501 + 501 + 501.
- R12. El 2x1 se dice explícito, para que el personal del bar lo entienda sin conocer la configuración (promos-2x1-claro S2-S4, S6; solo cambia el texto, no el cálculo de precios):
  - Panel: en el selector de tipo se lee "2x1 (la 2.ª sale gratis)". La lista de promos sigue con el "2x1" corto (`{tipo} · 2x1`) para no repetirlo.
  - Vista previa "Así quedarían los precios", del 2x1, en frases con el precio de lista real de cada producto afectado: "Pide 1 → paga $ 14.000 (sin promo todavía)" y "Pide 2 → paga $ 14.000 en vez de $ 28.000: la 2.ª sale gratis". Porcentaje y monto conservan la vista previa de siempre ("1 unidad: {lista} → {promo}", "2 unidades: …").
  - Hoy (comensal): "2x1: la 2.ª sale gratis".
  - Comanda del mozo: debajo del nombre del producto, el mismo texto "2x1: la 2.ª sale gratis", solo si el 2x1 se aplicaría a un ítem cargado ahora: promo `activa`, no borrada, producto o categoría cubiertos, dentro de la franja y con usos disponibles (misma regla que el motor, `dosPorUnoAplica`). Una promo pausada, vencida, borrada, fuera de horario o con el tope de usos agotado no muestra el aviso. Es solo un aviso: no cambia lo que se cobra, que lo decide el servidor al enviar.
  - El aviso sale de la consulta `promos:dosPorUnoActivos` (`orders.create`). El reloj que decide es el del servidor (`Date.now()`); el argumento `minuto` que manda la comanda solo obliga a Convex a volver a calcular cada minuto, así el aviso aparece y desaparece en los bordes de la franja sin recargar. Su valor se ignora.
- R13. Cada promo aplicada tiene su línea propia en la cuenta, la del mozo y la del comensal (promos-2x1-claro S5; cambia la regla anterior de "sin promo por ítem en la cuenta del comensal" y vale para porcentaje, monto y 2x1): "Promo 2x1 −$ 14.000" para el 2x1 y "Promo {nombre} −{monto}" para las demás, bajo el título accesible "Promos aplicadas".
  - Es una línea por promo, no por ítem: se suman todos los ítems de la sesión que recibieron esa promo, aunque estén en varios pedidos (un 2x1 con la 1.ª unidad en una comanda y la 2.ª en otra es una sola línea).
  - Los ítems anulados no suman: anular la unidad gratis (o la que la completa) saca o reduce la línea al recontar los pares.
  - Explica una parte de «Descuentos» y no cambia ningún total: consumo, descuentos, saldo y pagos son los de antes. Sin ítems con promo no hay líneas.
  - El comensal ve solo estas líneas agregadas; la etiqueta de promo de cada ítem sigue siendo solo del personal.
- R14. La libre es una promo de tipo `libre` (monto fijo en `valor`, alcance producto o categoría, sin límite de usos) que el motor automático nunca aplica (decisión del dueño: no se regala por error). Se carga explícito, solo en el canal mesa, con `comandas:enviar` u `orders:agregarItems`.
- R15. Cobro por persona (decisión del dueño): el mozo carga el ítem de la libre con cantidad = personas, al monto fijo; se asigna a personas como cualquier ítem (pago-por-items), así que cada uno paga la suya. Es un ítem sin producto, sin sector y ya `entregado`, y no pasa por la cocina.
- R16. "Va por la libre": el ítem elegible marcado se guarda a $0 con la foto de la libre (`libre` con `promoId`, `nombre` y `rol` `porLaLibre`); el ítem de la libre guarda `rol` `cobro`. Los ítems por la libre no reciben otra promo ni cuentan para un par 2x1; el descuento puntual del personal sí se aplica al ítem de la libre. Un elegible sin marcar sigue las reglas normales, incluida otra promo automática activa.
- R17. Sin límite (decisión del dueño): mientras dure el horario de la promo, la mesa puede cargar todos los ítems por la libre que quiera; la app no controla qué persona comió qué.
- R18. Al terminar la franja no se puede cargar la libre ni ítems por la libre; los ya cargados conservan su precio (R4).
- R19. Anular el ítem de la libre mientras la mesa tenga ítems por la libre activos se rechaza con CONFLICT (decisión del dueño): hay que anular primero esos ítems.
- R20. La libre y el 2x1 en la misma mesa (promo-libre T5): (a) la libre nunca genera una línea "Promo … −$" (R13): sus ítems por la libre ya están a $ 0 con la etiqueta "por la libre" y el ítem de cobro de la libre cobra su monto fijo por persona; la cuenta muestra solo las líneas de las promos automáticas (2x1, porcentaje, monto) y las líneas siguen sumando el total. (b) Una unidad por la libre no cuenta para el par del 2x1 (ni al cargar ni al recontar tras una anulación): con 2x1 en un producto, una unidad por la libre no hace gratis la siguiente unidad normal. (c) El aviso "2x1: la 2.ª sale gratis" de la comanda (R12) solo aparece en el listado de productos al cargar, nunca en un renglón de la comanda, así que no se muestra en uno marcado "va por la libre" (que sale $ 0 y no cuenta para el 2x1). (d) El selector de tipo del panel ofrece cuatro tipos: Porcentaje, Monto fijo, "2x1 (la 2.ª sale gratis)" y Libre.

## 6. Validaciones
- Nombre obligatorio; porcentaje entero de 1 a 100; monto entero positivo por unidad; tope entero positivo.
- Productos y categorías existentes; alcance "producto" o "categoría" necesita al menos uno.
- Vigencia coherente (desde ≤ hasta) y que no haya terminado: crear una promo cuya vigencia ya terminó devuelve CONFLICT, así nunca nace vencida.
- Días de 0 a 6 y horario con "desde" antes de "hasta".
- Libre: monto entero positivo por persona, alcance producto o categoría (no "cuenta") y sin límite de usos.
- Antes de guardar, el formulario valida en el celular con la misma regla y muestra la vista previa.
- Blindaje QA: el nombre admite hasta 80 caracteres y el límite de usos es un entero entre 1 y 1.000.000. Un producto o categoría que usa una promo no eliminada no se puede borrar (`CONFLICT`, con el nombre de la promo): hay que sacarlo de la promo o eliminar la promo antes.

## 7. Permisos
`promos.manage` (solo el dueño por defecto) para todo el panel, salvo la consulta `promos:dosPorUnoActivos` (aviso de la comanda), que pide `orders.create` (mozo, encargado, dueño). Los ítems con promo los ve el personal que ya ve la cuenta; las líneas por promo de la cuenta (R13) las ve también el comensal con acceso a su mesa. La consulta pública de Hoy no pide sesión.

## 8. Estados y transiciones
Guardar una promo nueva la **activa en el acto** (decisión del dueño: "una vez que se le da guardar quiero que se active automáticamente"). No hay paso de activar.

`activa` → `pausada` ↔ `activa`; `activa` → `vencida`.

- Guardar y activar: `crear` guarda la promo `activa` y programa su vencimiento.
- Editar: conserva el estado (una pausada sigue pausada). Una `vencida` no se edita.
- Pausar y reanudar: reanudar una promo cuya vigencia ya terminó devuelve CONFLICT.
- Vencer: automático a la medianoche del bar posterior al último día de vigencia, o a mano con "Dar por vencida" (con confirmación; no se puede volver a activar). Una pausada fuera de vigencia sigue pausada.
- Borrar: borrado lógico, en cualquier estado, con confirmación. La promo desaparece del panel, de Hoy y del motor y nunca vuelve a aplicar; la fila queda para que los ítems ya cargados conserven su foto y sus usos. Se audita.
- `borrador` queda solo en el esquema para filas heredadas; nada lo produce, y guardarlo lo pasa a `activa`.

## 9. Manejo de errores
- Promos en conflicto mal configuradas: aviso al guardar, no bloquea. `superpuesta`: otra promo no vencida comparte producto, día, horario y vigencia (gana la de mayor beneficio al cargar, nunca se suman). `regala`: alguna unidad queda en $0.
- Cargar la libre o un ítem por la libre se rechaza con CONFLICT y mensaje claro cuando la mesa no tiene la libre cargada, el producto no entra en la libre, la libre no está activa o está fuera de su horario. Un rechazo no deja ítems, totales ni contadores cambiados. Anular la libre con ítems por la libre activos: CONFLICT (R17).
- Transición no permitida: `INVALID_TRANSITION`. Promo borrada o inexistente: `NOT_FOUND`. Reanudar o activar con la vigencia terminada, o crear con vigencia terminada: `CONFLICT`.

## 10. Criterios de aceptación
Reglas con test. El dueño probó el flujo en el celular y lo aprobó ("todo anda 10 puntos", 30/11/2026).

## 11. Escenarios de prueba
- Promo de martes 20 a 23 h aplicada a las 22:59 y no a las 23:01.
- Dos promos no acumulables → gana la mayor.
- Promo 20 % + descuento puntual del 10 % sobre un ítem de $1000: la promo deja $800 y el descuento es $80 (no $100).
- 2x1 con 3 unidades del mismo producto en dos comandas: la segunda es gratis y la tercera paga; si se anula la primera, el recuento mueve la gratis.
- Con tope de 2 usos, la tercera unidad bonificable paga precio de lista.
- Guardar una promo nueva la deja `activa`; borrarla la saca de Hoy y no cambia los ítems ya cargados.
- Ítem del anfitrión: pierde la promo y devuelve su uso.
- Panel: el selector dice "2x1 (la 2.ª sale gratis)" y la vista previa de un 2x1 de Fernet Jarra a $ 14.000 dice "Pide 1 → paga $ 14.000 (sin promo todavía)" y "Pide 2 → paga $ 14.000 en vez de $ 28.000: la 2.ª sale gratis".
- Comanda con un 2x1 vigente: el producto muestra "2x1: la 2.ª sale gratis"; con la promo pausada, borrada, fuera de franja o sin usos, no.
- Cuenta con un 2x1 en dos comandas: una sola línea "Promo 2x1 −$ 14.000"; si se anula la unidad gratis, la línea desaparece. Una promo de porcentaje o monto se ve como "Promo {nombre} −{monto}".
- Cuenta del comensal: ve las líneas por promo, pero ningún ítem trae el nombre de su promo.
- Libre de $ 15.000 con 2 personas: el ítem de la libre cobra 2 × $ 15.000; una pizza marcada "va por la libre" sale $0 y otra sin marcar paga su precio de carta.
- Cargar un ítem por la libre sin libre en la mesa, con un producto que no entra o fuera de horario → CONFLICT sin cambios.
- Anular la libre con ítems por la libre → CONFLICT; anulando primero esos ítems, se puede.
- Hoy lista la libre activa como "$ 15.000 por persona" y no ofrece ninguna acción para cargarla; una pausada o de otro día no aparece.

## 12. Dependencias
pedidos-core. Se apoya en comandas-mozo, cuenta-en-vivo, pago-por-items y descuentos-puntuales (la cuenta y los descuentos usan el precio con promo), reservas (anfitrión) y carta-publica (Hoy). Textos y líneas del 2x1: `odd/tasks/promos-2x1-claro.md`. Decisiones: ADR-013 (`docs/decisiones/ADR-013-promos.md`).

## 13. Riesgos conocidos
Configuración errónea que regala producto: vista previa al guardar con el precio de una y de dos unidades, y avisos `superpuesta` y `regala`. Como guardar activa al instante, la vista previa es la última revisión antes de que corra.

Límites conocidos:
- **El comensal todavía no puede pedir en mesa.** No existe un camino de escritura de pedidos de mesa hecho por el comensal: solo cargan ítems el mozo (`comandas:enviar`) y `orders:agregarItems` sobre un pedido con sesión. Cuando exista ese camino, **debe llamar a `aplicarPromosMesa`** (`convex/_lib/promosPedido.ts`), o ese pedido saldrá sin promo.
- **F2.** Los ítems cubiertos por un pago por ítems conservan su promo y no se recalculan (comportamiento previo).
- **F3.** Anular después el descuento del anfitrión no restituye la promo.
- Un ítem ya cobrado conserva su promo aunque se anule; no se recuenta un 2x1 sobre un ítem ya cobrado, cubierto por un pago por ítems o con otra promo ganadora (igual cuenta como unidad del par).
- Los pickers de productos y categorías del formulario necesitan `products.read`; sin él, solo se pueden crear promos de toda la cuenta.
- La pantalla de cobrar (`cobrar-detalle.tsx`) no muestra la etiqueta de la promo; sí la ven la mesa del mozo y la
