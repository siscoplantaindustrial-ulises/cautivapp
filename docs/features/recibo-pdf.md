# recibo-pdf

Etapa: 3 · Riesgo: medio

## 1. Objetivo
Que cada pago tenga un comprobante descargable para no imprimir.

## 2. Alcance
- PDF con establecimiento, fecha y hora, número de operación, canal, consumos pagados, descuentos, propina, total, medio y estado.
- Leyenda: "Comprobante interno de pago. No válido como factura."
- Descarga al terminar de pagar, desde el enlace de seguimiento y desde Mi cuenta.
- Envío por email opcional.

## 3. Fuera de alcance
Factura electrónica.

## 4. Requisitos funcionales
- RF1. Recibo por pago y recibo de cuenta completa.
- RF2. Numeración correlativa.

## 5. Reglas de negocio
- R1. Solo se genera para pagos aprobados o registrados manualmente.
- R2. Un pago parcial lista solo lo que cubre.
- R3. El recibo de cuenta completa existe cuando el saldo llega a cero.
- R4. Un recibo de mesa solo se descarga con acceso válido de esa sesión o desde la cuenta de quien pagó.
- R5. Los importes salen del pago registrado, no de la carta actual.
- R6. Una devolución posterior se refleja en un recibo nuevo; el original no cambia.

## 6. Validaciones
No aplica.

## 7. Permisos
Ver R4; el personal con `payments.register` puede reimprimir.

## 8. Estados y transiciones
No aplica.

## 9. Manejo de errores
Si falla la generación, el pago sigue aprobado y se reintenta.

## 10. Criterios de aceptación
Reglas con test; PDF legible en celular.

## 11. Escenarios de prueba
- Recibo de otra mesa con id alterado → no encontrado.
- Cambio de precio posterior no altera un recibo.

## 12. Dependencias
pagos-mercadopago.

## 13. Riesgos conocidos
Que se lo tome como factura: leyenda visible.

## 14. Decisiones pendientes
Validación fiscal del dueño con su contador antes del lanzamiento.
Dirección, CUIT y teléfono del bar: campos opcionales `direccion`, `cuit` y `telefono` en `bars/la-cautiva/bar.ts`. Hoy están vacíos y el recibo los omite hasta que el dueño los pase.

## 15. Estado de implementación (24/11/2026)
Alcance acordado: lo que existe hoy. Ver `odd/tasks/recibo-pdf.md`.
- Hecho: recibos de take-away, viandas y cobros manuales. Tienen numeración correlativa, foto inmutable y un recibo nuevo por cada devolución aprobada. Si la emisión falla, la conciliación la reintenta.
- El PDF tiene estilo ticket de 80 mm y se genera en el navegador.
- Dónde se descarga:
  - en el seguimiento del take-away, que también es la vuelta de Mercado Pago;
  - en Viandas;
  - en Mi cuenta;
  - en panel → Pagos, con "Reimprimir recibo" para `payments.register`.
- Hecho (recibo-mesa, `odd/tasks/recibo-mesa.md`): recibos de los pagos de mesa, con el mismo formato y la misma numeración.
  - Cada pago de mesa aprobado o registrado emite su recibo, con canal "Mesa N". Los importes salen del pago registrado.
  - Solo lo ve el celular que pagó (acceso del pago). Con otro acceso o un id alterado: no encontrado. El personal con `payments.register` lo reimprime desde panel → Pagos.
  - Cuando el mozo cobra a pedido de un celular, el recibo aparece en la pantalla de ese comensal. Un cobro sin pedido previo queda solo para reimprimir en el panel.
  - Pago parcial: una línea "Parte X de N · Mesa M" (partes iguales) o "Pago parcial · Mesa M" (monto suelto). Por ítems o por persona: solo lo que cubrió (R2). Cuenta entera: todos los consumos.
  - Un pago que salda el resto tras pagos anteriores lista todos los consumos y la fila "Pagado antes" (`pagadoAntes`).
  - Filas propias, solo cuando existen: promo, descuento y propina.
  - Cuenta completa (R3): al llegar el saldo a cero se emite un recibo "CUENTA COMPLETA" con todos los consumos y un bloque de pagos por medio, sin quién pagó. Lo ven todos los celulares de la sesión. Hay uno por sesión y es inmutable.
  - Las devoluciones de pagos de mesa generan su recibo nuevo (R6), como las de take-away.
  - En "Mi mesa": "Tu recibo" con "Descargar recibo" al aprobarse el pago, y el desplegable "Recibos" con "Tus recibos de esta mesa". Si la emisión falla, el pago sigue aprobado y se reintenta.
- Límites conocidos (pendientes):
  - si el comensal vuelve a entrar a la mesa desde otro navegador, obtiene un acceso nuevo y deja de ver los recibos anteriores;
  - el recibo de cuenta completa no se emite si el saldo llega a cero por anular un ítem;
  - al cerrarse la sesión, los comensales pierden el acceso al recibo de cuenta completa; el personal lo reimprime con la consulta `recibos:delaCuenta` (todavía no hay botón en el panel);
  - en los pagos por ítems o por persona los importes van netos y sin fila de descuento, porque los descuentos no se reparten entre los pagos.
- Afuera por ahora: el envío por email.
