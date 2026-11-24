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
- Pendiente hasta que existan sus features:
  - el recibo de mesa y el de cuenta completa (R3, R4 de mesa);
  - la propina y los descuentos;
  - el pago parcial por ítems (R2).
- Afuera por ahora: el envío por email.
