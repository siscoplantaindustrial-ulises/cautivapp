# caja-diaria

Etapa: 3 · Riesgo: alto

## 1. Objetivo
Controlar el dinero de cada turno con apertura, movimientos y cierre con arqueo.

## 2. Alcance
- Apertura con fondo inicial.
- Libro de movimientos: cobros por medio, propinas, ingresos, egresos, devoluciones, ajustes.
- Cierre con efectivo esperado, contado, diferencia y explicación.
- Resumen por medio de pago y canal.

## 3. Fuera de alcance
Contabilidad. Distribución de propinas.

## 4. Requisitos funcionales
- RF1. Abrir, registrar ingreso o egreso con motivo, cerrar.
- RF2. Ver el turno en vivo.
- RF3. Historial de cierres.

## 5. Reglas de negocio
- R1. Una sola caja abierta por tenant a la vez (o por punto de cobro si se configura).
- R2. Los cobros en efectivo requieren caja abierta.
- R3. Los saldos se calculan desde los movimientos; no se editan.
- R4. Un cierre confirmado no se modifica: se corrige con un ajuste auditado en el turno abierto.
- R5. Las propinas se registran como movimiento propio, separado de la venta.
- R6. Una devolución de un pago de un turno ya cerrado se registra en el turno actual con referencia al original.
- R7. Diferencia distinta de cero exige explicación y avisa al dueño.

## 6. Validaciones
Montos ≥ 0 en centavos; motivo obligatorio en ingresos, egresos y ajustes.

## 7. Permisos
`cash.open`, `cash.close`; ajustes solo con `settings.manage`.

## 8. Estados y transiciones
`abierta` → `cerrada`.

## 9. Manejo de errores
Intento de cobro en efectivo sin caja: mensaje con acceso directo a abrirla.

## 10. Criterios de aceptación
Reglas con test; un turno simulado cuadra al centavo.

## 11. Escenarios de prueba
- Turno con efectivo, Mercado Pago, propina, egreso y devolución → arqueo correcto.
- Editar un cierre → no existe; ajuste genera movimiento.
- Devolución de un turno anterior.

## 12. Dependencias
pagos-mercadopago, auditoria.

## 13. Riesgos conocidos
Turnos reales distintos a los supuestos.

## 14. Decisiones pendientes
Organización de turnos. Quién corrige cobros en efectivo. Distribución de propinas.
