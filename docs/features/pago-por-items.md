# pago-por-items

Etapa: 4 · Riesgo: alto

## 1. Objetivo
Que quien se va antes pague solo lo suyo y la mesa siga abierta para el resto.

## 2. Alcance
- Elegir ítems propios de la cuenta.
- Dividir un ítem compartido entre N participantes.
- Marcar lo pagado para que nadie lo pague de nuevo.

## 3. Fuera de alcance
Lo cubierto por pago-en-mesa.

## 4. Requisitos funcionales
- RF1. Seleccionar ítems y fracciones, ver el monto y pagar.
- RF2. Ver qué ítems ya están pagados o en proceso.

## 5. Reglas de negocio
- R1. La suma de fracciones asignadas de un ítem nunca supera la cantidad original.
- R2. El importe de una fracción se calcula con `allocate`, incluido el descuento proporcional del ítem.
- R3. Un ítem o fracción en un pago en curso queda reservado y no puede elegirse en otro pago.
- R4. El saldo manda: si antes hubo pagos por monto, el último paga el saldo restante, no la suma de sus ítems.
- R5. Ítems bonificados al anfitrión no se pueden elegir.
- R6. Cada pago parcial tiene su recibo con solo lo que cubrió.

## 6. Validaciones
Fracciones de 1/2 a 1/10; al menos un ítem.

## 7. Permisos
Comensal con acceso.

## 8. Estados y transiciones
Fracción: `disponible` → `reservada` → `pagada`, o `reservada` → `disponible` si el pago falla.

## 9. Manejo de errores
Ítem tomado por otro mientras elegía: se avisa y se quita de la selección.

## 10. Criterios de aceptación
Reglas con test; la igualdad de `docs/testing.md` se cumple en todos los escenarios.

## 11. Escenarios de prueba
- Pizza de $9.000 dividida en 4 → 2.250 cada uno; con descuento de 15 %, reparto exacto.
- Dos personas eligen el mismo ítem a la vez → uno lo obtiene.
- Pago por monto y luego por ítems → el último paga el saldo.

## 12. Dependencias
pago-en-mesa.

## 13. Riesgos conocidos
Complejidad de interfaz: probar con usuarios mayores en el piloto.

## 14. Decisiones pendientes
Reglas definitivas de asignación de ítems compartidos (por defecto, partes iguales entre quienes lo comparten).
