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
Promos automáticas (promos, hecha): se aplican solas al cargar el ítem y se acumulan con el descuento puntual (primero la promo; ver más abajo y `docs/features/promos.md`).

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
- Blindaje QA: el porcentaje máximo por rol admite hasta 2 decimales (como el resto del panel); más decimales se rechaza con `INVALID_INPUT`.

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
Resueltas (ver `odd/tasks/descuentos-puntuales.md`, L2, L3 y L6):
- Límites por rol: se construyen completos pero apagados por defecto.
- Autorizado por: se elige de una lista de usuarios con `discounts.approve`.
- Sobre qué: se elige al cargarlo, la cuenta entera o un ítem (una línea de la cuenta).
- R6 (beneficio del anfitrión): se dejó para reservas y ya está hecho allá (`docs/features/reservas.md`, `descuentos:anfitrion` y `descuentos:aplicarAnfitrion`).
- Quien tiene `discounts.approve` nunca queda limitado; el mozo no cancela su propio descuento pendiente.

## 15. Estado de implementación (26/11/2026)
Ver `odd/tasks/descuentos-puntuales.md`.
- Backend (T1, S1–S9) y límites por rol con aprobación (T2, S10): hecho. Pantalla del mozo (T3), cuenta del comensal y ticket (T4) y panel (T5): ver abajo. R6 (anfitrión) se construyó con reservas.
- **Tabla `discounts`**: ver `docs/modelo-datos.md`. El importe no se guarda. `itemsAfectados` se congela al cargar: el ítem elegido (`item`) o los ítems no anulados y sin cobrar de la sesión (`sesion`). Los ítems que se piden después no entran en un descuento ya cargado.
- **API** (`convex/descuentos.ts`, todas con `discounts.apply`):
  - `descuentos:aplicar` `{ mesaId, clave, alcance, itemId?, tipo, valor, motivo, autorizadoPor }` → `{ id }`. `mesaId` es el id de la URL (inválido: `NOT_FOUND`). `clave` de 16 a 64 caracteres `[A-Za-z0-9_-]`, la genera el cliente una vez por envío (R5). El mismo envío devuelve el mismo `id`, aunque la sesión ya se haya cerrado; la misma clave desde otra mesa es `CONFLICT`.
  - `descuentos:anular` `{ discountId, motivo? }` → `null`.
  - `descuentos:deSesion` `{ mesaId }` → lista de la sesión abierta, del más viejo al más nuevo, en cualquier estado: `{ _id, alcance, itemId, itemNombre, tipo, valor, motivo, estado, monto, aplicadoPor, autorizadoPor, creadoEn, anulable }`. `monto` es lo que descuenta hoy (0 si no está `aplicado`). Sin sesión abierta devuelve `[]`.
  - `descuentos:autorizadores` `{}` → `[{ _id, nombre }]`: usuarios activos con `discounts.approve` (el dueño —el rol de sistema `dueno` siempre tiene todo el catálogo, calculado al leer—, el rol `encargado` según su lista guardada y quien lo tenga como permiso extra).
- **Validaciones** (todas antes de escribir; la fila, la auditoría y los avisos quedan como estaban): clave inválida o `alcance`/`itemId` que no se corresponden → `INVALID_INPUT`; porcentaje fuera de 1–100 ("El porcentaje tiene que estar entre 1 y 100."); monto no entero o ≤ 0; monto mayor a lo que queda por descontar en lo afectado ("El monto no puede superar lo que se descuenta."); motivo vacío ("Indicá el motivo del descuento."); `autorizadoPor` sin `discounts.approve` o inactivo ("Elegí a alguien que pueda autorizar descuentos."). Mesa sin sesión abierta o sin nada pendiente de pago → `CONFLICT`; ítem ya cobrado o anulado → `CONFLICT` ("Ese ítem ya está pagado: no se le puede aplicar un descuento."); ítem de otra mesa → `NOT_FOUND`. Anular: descuento que no está `aplicado` → `INVALID_TRANSITION`; si algo de lo que alcanza ya está cobrado → `CONFLICT` ("No se puede anular: lo que alcanza este descuento ya está pagado.").
- **Nota (pago-en-mesa, ADR-010)**: `cobrarSesion` ya no existe y la cobertura de pagos de sesión por pedido se deriva. Aplicar, aprobar o anular un descuento se rechaza mientras la sesión tenga una reserva activa o un pago en proceso. Ver `docs/features/pago-en-mesa.md`.
- **"Pagado"** (R3): un ítem está pagado cuando su pedido tiene algún pago recibido (`pedidoCobrado`, igual que `anularItem`). Ese ítem no se descuenta ni se anula su descuento.
- **Cálculo** (R4): `repartirDescuentos` (`_lib/totales.ts`) aplica los descuentos en el orden de carga. Cada uno se calcula sobre los subtotales originales de lo que alcanza (no se componen), con tope en lo que le queda a esos ítems, y se reparte con `allocate` ponderando por lo que le queda a cada ítem: suma exacta, centavos enteros y ningún ítem por debajo de 0. `_lib/descuentos.ts` (`descuentoPorItem`) lo aplica a las filas de la sesión. Un descuento de toda la cuenta no alcanza a los ítems ya bonificados al 100 % (neto 0: los del anfitrión o cualquier descuento del 100 % por ítem): quedan fuera de su base y de su reparto al cargarlo (reservas S12); los ítems con descuento parcial siguen en la base original. Lo mismo vale al aprobar un descuento de toda la cuenta pendiente (`evaluarDescuento`, vista previa de `descuentos:pendientes` incluida): los ítems que quedaron en neto 0 mientras esperaba se sacan de su lista congelada antes de aplicarlo. Si no queda ningún ítem con algo por descontar, se rechaza como siempre: `CONFLICT` "No hay nada pendiente de pago para descontar."
- **Con promos (promos R7)**: el descuento puntual (por ítem o de toda la cuenta) se calcula sobre el precio **con promo** del ítem (`subtotal − promo.descuentoTotal`), no sobre el de lista: `descuentoPorItem` toma esa base y el tope es lo que queda. Ejemplo: promo del 20 % y descuento del 10 % sobre un ítem de $1000 → promo $200, descuento $80. El dinero de la promo se suma al `descuento` de cada ítem y a `descuentos` de la cuenta. El 100 % del anfitrión es la excepción: el ítem pierde su promo y el 100 % queda sobre el precio de lista (F3: anular ese descuento no restituye la promo).
- **Cuenta**: `cuentaConPedidos` calcula el descuento de cada ítem (`ItemCuenta.descuento`, 0 si no tiene), el total `descuentos`, y el saldo de cada pedido ya neto, de modo que `cobrarSesion` cobra exactamente el saldo con descuento y `consumo − descuentos = pagado + enProceso + saldo` se mantiene. La ven igual el mozo (`comandas:cuenta`) y el comensal (`mesas:cuenta`). `orders:obtener` suma en `totales.descuentos` la parte de ese pedido.
- **Auditoría** (entidad `discounts`): `discounts.apply` (motivo obligatorio, con `autorizadoPor`), `discounts.void`; `discounts.approve` y `discounts.reject` (T2); `configuracion.discountLimits` (entidad `configuracion`) al guardar los límites. Rótulos en `bars/la-cautiva/copy.ts`.
- **Aviso al dueño** (S8): `encolarAviso` con clave `descuento.aplicado:<id>` a los miembros activos con rol `dueno` que tengan canal push. Texto: título "Descuento cargado", cuerpo "Mesa N · Descuento sobre la cuenta" o "… sobre un ítem", sin monto, motivo ni autorizador (avisos R5). Un reintento no lo repite.
- **Permiso nuevo** `discounts.approve`: lo tienen el dueño y el rol `encargado` (por defecto). Etiqueta "Autorizar y aprobar descuentos".
- **Tests**: `convex/descuentos.test.ts` (escenarios de §11, validaciones, idempotencia, anulación, aviso), `convex/_lib/totales.test.ts` (`repartirDescuentos`).
- **Límite por rol (T2, S10 R2)**: apagado por defecto. Se guarda en la fila única de `configuracion` (`limitesDescuento`: `activo` y, por rol, `porcentajeMax` y/o `montoMax` en centavos; los roles se identifican por su `clave`). Lectura/escritura en `_lib/configuracion.ts` (`getLimitesDescuento`); sin fila o sin el campo, está apagado. Con el interruptor apagado `aplicar` se comporta exactamente como en T1.
- **`descuentos:aplicar` con el límite activo**: si el descuento supera el límite del rol de quien lo carga (su porcentaje sobre lo que alcanza, o su importe calculado, contra `porcentajeMax` / `montoMax`; un monto se compara también como porcentaje de lo que alcanza), se guarda en `pendiente_aprobacion`: no cuenta en cuenta ni saldos y se audita `discounts.apply` con `estado: pendiente_aprobacion`. Un rol sin entrada, o una entrada con una sola cota, solo se limita por lo que tenga. **Decisión**: quien tiene `discounts.approve` nunca queda limitado (podría aprobárselo él mismo). La idempotencia (S6) es la misma: el reintento devuelve el mismo `id`.
- **API de aprobación** (`convex/descuentos.ts`, todas con `discounts.approve`):
  - `descuentos:pendientes` `{}` → de todas las mesas, del más viejo al más nuevo: `{ _id, mesaNumero, alcance, itemNombre, tipo, valor, monto, motivo, aplicadoPor, autorizadoPor, creadoEn, aprobable, conflicto }`. `monto` es lo que descontaría hoy; `aprobable`/`conflicto` anticipan si aprobarlo se rechazaría ahora y por qué.
  - `descuentos:aprobar` `{ discountId }` → `null`. `pendiente_aprobacion` → `aplicado`; se revalida al aprobar: mesa abierta ("La mesa no está abierta."), ítems afectados sin pagar ("No se puede aprobar: lo que alcanza este descuento ya está pagado."), algo por descontar ("No hay nada pendiente de pago para descontar.") y que un monto siga entrando ("No se puede aprobar: el monto supera lo que queda por descontar."); si no, `CONFLICT` y nada cambia. Audita `discounts.approve`.
  - `descuentos:rechazar` `{ discountId, motivo? }` → `null`. `pendiente_aprobacion` → `rechazado` (queda la fila, no cuenta). Audita `discounts.reject` con el motivo si lo hay.
  - Cualquier otro estado, o repetir la acción, es `INVALID_TRANSITION`; id inexistente, `NOT_FOUND`. Se guarda `resueltoPor`, `resueltoEn` y `motivoResolucion`.
  - **Decisión**: el mozo solo anula un `aplicado` (sin cambios); no puede cancelar su propio descuento pendiente (fuera de alcance: lo resuelve quien aprueba).
- **`descuentos:deSesion`** muestra los pendientes y rechazados con `monto` 0 y `anulable` false.
- **API de límites** (`convex/configuracion.ts`, con `settings.manage`): `configuracion:limitesDescuento` `{}` → `{ activo, roles: [{ rol, nombre, porcentajeMax | null, montoMax | null }] }` (todos los roles del bar); `configuracion:guardarLimitesDescuento` `{ activo, roles: [{ rol, porcentajeMax?, montoMax? }] }` → `null`, reemplaza los límites. Validaciones (`INVALID_INPUT`, antes de escribir): porcentaje 1–100 ("El porcentaje máximo tiene que estar entre 1 y 100."), monto entero > 0 ("El monto máximo tiene que ser un importe entero mayor a 0."), rol existente ("Ese rol no existe.") y sin repetir ("Cada rol puede figurar una sola vez."); las entradas sin cotas se descartan. Crea la fila de `configuracion` con los valores por defecto si no existía. Audita `configuracion.discountLimits` (antes/después).
- **Avisos (S8, S10)**: un descuento pendiente avisa a todos los usuarios activos con `discounts.approve` (el dueño incluido) con clave `descuento.pendiente:<id>`, título "Descuento para aprobar", cuerpo "Mesa N · Descuento sobre la cuenta|un ítem", sin montos (avisos R5) y con enlace a `/panel/descuentos` (la pantalla llega en T5). Ese es el aviso al dueño de ese descuento: no se manda además `descuento.aplicado:<id>`, ni al aprobarlo. Un descuento que se aplica directo sigue avisando al dueño como en T1.
- **Tests (T2)**: `convex/descuentosLimites.test.ts`.
- **Pantalla del mozo** (T3, `components/comandas/`): en la pantalla de la mesa, "Descuento" sobre la cuenta entera y por ítem. El formulario pide tipo (% o monto), valor, motivo y "autorizado por" (lista de `descuentos:autorizadores`) y manda una clave de idempotencia por envío. Si la lista viene vacía, en lugar de un select vacío muestra el aviso "Todavía no hay nadie que pueda autorizar descuentos. El dueño tiene que darle el permiso a un rol en Roles." La lista muestra los descuentos de la sesión con su estado y "Anular" donde el servidor lo permite.
- **Ticket** (T4, `components/cuenta/ticket-cuenta.tsx`, igual en Mi mesa y en la cuenta del mozo): cada línea con descuento muestra "Descuento −$X" con el importe bruto tachado; abajo, la línea de descuentos del total.
- **Panel `/panel/descuentos`** (T5, `components/panel-descuentos/`, `lib/descuentos-panel/`): entrada "Descuentos" en la navegación del panel (permiso `discounts.approve`). Dos secciones según permiso:
  - "Para aprobar" (`discounts.approve`): lista `descuentos:pendientes` con mesa, cuenta o ítem, tipo y valor, monto, motivo, quién lo cargó, quién lo autorizó y la hora. "Aprobar" (`descuentos:aprobar`) y "Rechazar" con motivo opcional (`descuentos:rechazar`). Las filas con `aprobable: false` muestran el `conflicto` y solo permiten Rechazar. El aviso "Descuento para aprobar" enlaza acá.
  - "Límites por rol" (`settings.manage`): interruptor y, por rol, máximo en % (1–100) y máximo en $; vacío = sin tope. Aclara que viene apagado. Lee y guarda con `configuracion:limitesDescuento` / `guardarLimitesDescuento`.
  - Validación y etiquetas puras con test en `lib/descuentos-panel/`; textos en `bars/la-cautiva/textos-panel-descuentos.ts`.
- R6 (beneficio del anfitrión): hecho con reservas (T5). Descuento del 100 % por ítem marcado, `origen: anfitrion`, sin límite por rol ni aprobación, con `autorizadoPor` el mozo; presentes 5 a 50; una vez por sesión (de nuevo solo tras anularlo). Un % sobre toda la cuenta aplicado después se calcula solo sobre lo que queda: los ítems ya bonificados al 100 % (los del anfitrión) no cuentan en su base ni en su reparto (reservas S12; un 10 % es el 10 % de los ítems restantes).
- **Pendiente**: prueba del dueño en el navegador y el celular de las pantallas.
