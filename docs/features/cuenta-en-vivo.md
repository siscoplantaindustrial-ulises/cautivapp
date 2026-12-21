# cuenta-en-vivo

Etapa: 4 · Riesgo: alto

## 1. Objetivo
Que el comensal vea la cuenta de su mesa en el celular, al instante.

## 2. Alcance
- Pantalla Mi mesa con la cuenta como ticket: ítems, descuentos, consumo, pagado, en proceso y saldo.
- Ítems idénticos en una sola línea ("3 × Cerveza"), aunque se hayan pedido en momentos distintos: mismo nombre, opciones, precio, estado de pago, promo y tipo de descuento (sin, parcial o total). Con nombres en la mesa se unen solo los ítems que son exactamente de los mismos comensales, dentro de su tarjeta ("2 × Cerveza" en la de María), y los "De todos" entre sí: nunca se mezcla lo de un comensal con lo de otro ni con lo de la mesa. Es solo la vista del ticket (`unirIguales`, `lib/cuenta/cuenta.ts`): no cambia totales, ni el cobro por ítems, ni la asignación.
- Marca de ítems ya pagados. Un ítem figura pagado cuando su pedido está cobrado por completo (neto de devoluciones). Los ítems con descuento llevan la marca "Descuento −$X" con el importe bruto tachado (descuentos-puntuales); los bonificados del anfitrión (reservas, hecho) se ven como cualquier ítem con descuento del 100 %; el pago por ítems los excluye (pago-por-items).
- Los ítems anulados se muestran tachados, sin monto ni motivo, y no cuentan en el consumo.
- Cobro manual simple de la mesa: el mozo registra efectivo o transferencia por el saldo completo, para que cerrar la mesa (mesas-y-sesiones R10) no pida siempre un motivo.

> Nota (pago-en-mesa, ADR-010): el cobro de mesa descrito abajo (un pago por pedido, saldo completo, "en proceso" siempre 0) quedó reemplazado. Hoy `comandas:cobrar` delega en el cobro de sesión de `pago-en-mesa`: un solo pago de sesión, y "en proceso" incluye reservas y pagos en curso. Ver `docs/features/pago-en-mesa.md` y ADR-010.

> Nota (pago-por-items, ADR-011): la cuenta también se agrupa por persona, con subtotal, cuando la sesión tiene personas, y cada ítem suma `enProceso`, `falta` y `libre`. No expone quién pagó (R3 sigue valiendo) y no cambia ninguna regla de esta feature. Ver `docs/features/pago-por-items.md`.

## 3. Fuera de alcance
- Pago en línea, pago parcial o por persona, y cobro de la mesa desde el celular (pago-en-mesa).
- Recibo PDF de mesa.
- Bonificados del anfitrión: el beneficio R6 de descuentos-puntuales ya está hecho en reservas y sus ítems llegan a la cuenta como descuentos del 100 %; pago-por-items está hecho. Los descuentos puntuales ya están hechos (descuentos-puntuales).

## 4. Requisitos funcionales
- RF1. Cada ítem cargado, anulado o descontado aparece sin recargar.
- RF2. El mozo ve la misma cuenta en la pestaña "Cuenta" de la pantalla de la mesa y desde ahí cobra.

## 5. Reglas de negocio
- R1. Solo se ve con acceso válido de la sesión.
- R2. Totales calculados en el servidor con pedidos-core.
- R3. No muestra quién pagó cada parte, solo qué está pagado.
- R4. Consumo − descuentos = pagado + en proceso + saldo, siempre.
  - Consumo: suma de los ítems no anulados de los pedidos no cancelados de la sesión (cada "Enviar" es un pedido). Se calcula con `calcularTotales` y los helpers de `convex/_lib/` (`totales.ts`, `pedidos.ts`, `cobros.ts`); la agregación vive en `convex/_lib/cuenta.ts`.
  - Descuentos: suma de los descuentos `aplicado` (descuentos-puntuales) más el dinero de las promos aplicadas a los ítems (promos: se guarda en cada ítem como foto y cuenta como descuento; el personal ve la etiqueta de la promo en cada ítem; el comensal no ve la promo por ítem, pero sí una línea por promo, "Promo 2x1 −$ 14.000" o "Promo {nombre} −{monto}", que explica parte de «Descuentos» sin cambiar ningún total: ver `docs/features/promos.md` R13); los pendientes de aprobación, rechazados o anulados no cuentan. La línea solo se muestra si es mayor que 0.
  - Pagado: lo cobrado menos lo devuelto (devoluciones no rechazadas).
  - En proceso: pagos `pending` o `processing`; los `created` no cuentan. Hoy es 0 en una mesa (llega con pago-en-mesa) y la línea solo se muestra si es mayor que 0.
  - Saldo: lo que resta, siempre derivado y nunca recortado a 0. Un saldo negativo es crédito de la mesa (por ejemplo, un ítem ya pagado que se anula después): se muestra como "A favor" para no romper la identidad.
- R5. Cobro manual de mesa (`comandas:cobrar`): todo o nada. Cobra el saldo completo de la sesión; no hay montos parciales. Crea un pago `approved` por cada pedido que todavía tiene saldo, por exactamente ese saldo, con el medio elegido (efectivo o transferencia), `registradoPor` y auditoría `payments.register`. Los pedidos pagados o cancelados no reciben pago. El monto sale de la cuenta del servidor, nunca del cliente. La suma cobrada es siempre igual al saldo de la sesión.
- R6. El cobro de mesa no emite recibo (ni PDF ni fila en `recibos`).
- R7. Los ítems anulados (o de un pedido cancelado) aparecen tachados, sin monto, sin motivo de anulación y sin notas.
- R8. La respuesta no incluye `registradoPor`, ids de Mercado Pago, `externalReference`, `reciboId`, medio, fechas de pago ni `dispositivo`/`tokenHash` de los accesos.

### API
- `mesas:cuenta({ qrId, token })`: pública. La sesión sale del token con `sesionDelAcceso`, nunca de un `sessionId` del cliente. Acceso revocado, pendiente, de otra mesa o sesión cerrada devuelve `null`.
- `comandas:cuenta({ mesaId })`: requiere `orders.read`; misma cuenta para la sesión abierta de la mesa. Un id mal formado, ajeno o una mesa sin sesión abierta devuelve `null`; sin permiso, NOT_FOUND.
- `comandas:cobrar({ mesaId, medio })`: requiere `payments.register`; `medio` es `efectivo` o `transferencia`. Devuelve `{ pagos, total }`. Un id mal formado o de una mesa inexistente es NOT_FOUND; los demás rechazos están en Validaciones.

## 6. Validaciones
- `medio` del cobro: solo `efectivo` o `transferencia`.
- Rechazos del cobro de mesa (CONFLICT, sin escribir nada):
  - sin sesión abierta: "La mesa no está abierta.";
  - saldo ≤ 0 (incluye el doble toque): "La mesa no tiene saldo para cobrar.";
  - pago en proceso: "La mesa tiene un pago en proceso: esperá a que se resuelva antes de cobrar.";
  - algún pedido con saldo a favor: "La mesa tiene saldo a favor: resolvelo con una devolución antes de cobrar."

## 7. Permisos
Comensal con acceso; personal con `orders.read` para ver la cuenta y `payments.register` para cobrarla.

## 8. Estados y transiciones
No aplica.

## 9. Manejo de errores
Acceso revocado o sesión cerrada: la pantalla lo dice y vuelve a la carta.
Los rechazos del cobro se listan en Validaciones.

## 10. Criterios de aceptación
Reglas con test; ítem cargado por el mozo aparece en el celular del comensal en menos de 2 segundos.

## 11. Escenarios de prueba
- Cierre de mesa con comensal mirando → pantalla de sesión cerrada.
- La respuesta no contiene datos de quién pagó.
- Identidad R4 en: sin pagos, pagado, devuelto, ítem anulado y pedido cancelado.
- Ítem pagado y luego anulado → saldo negativo, "A favor".
- Cobro de mesa con dos pedidos → un pago por pedido y la suma es el saldo; doble toque → un solo cobro.
- Cierre de mesa (R10): pide motivo solo con saldo > 0, también después de cobrar.

## 12. Dependencias
mesas-y-sesiones, comandas-mozo.

## 13. Riesgos conocidos
Ninguno adicional.

## 14. Decisiones
Decididas por el dueño (25/11/2026):
- Pago de mesa: saldo completo, un pago por pedido. Ver ADR-009.
- Recibo: no por ahora; el cobro de mesa no emite recibo.
- Ítems anulados: tachados, sin monto ni motivo.

Decididas por el equipo:
- Descuentos y "en proceso" se ocultan cuando valen 0.
- Un ítem figura pagado cuando su pedido está cobrado por completo.
- El saldo negativo no se recorta: se muestra "A favor".
- El cobro con un pedido a favor se rechaza para no cobrar más que el saldo de la sesión.

Postergadas:
- Recibo de mesa: queda para una feature propia si el dueño lo pide.
- Pago parcial o por persona, y pagos en proceso de una mesa: pago-en-mesa (necesita pagos a nivel sesión, ver ADR-009).
- Bonificados del anfitrión: el beneficio R6 de descuentos-puntuales ya está hecho en reservas (descuento del 100 % por ítem). Los descuentos puntuales ya están en la cuenta.

Pendiente: prueba del dueño en el celular (acceso del comensal y pantallas del mozo con datos reales).
