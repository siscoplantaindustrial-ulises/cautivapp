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

### Propuesta del dueño (25/11/2026)
Idea anotada, no vinculante: no cambia las reglas de §5 ni agrega requisitos. Surgió al probar cuenta-en-vivo y se evalúa junto con los pagos parciales.

**Caso base.** En la mesa 3 hay tres personas y un solo dispositivo. El mozo carga una comanda "a nombre de" Pepito (coca y arroz) y otra "a nombre de" María (pizza y 2 cervezas). Lautaro comparte la pizza con María y no tiene nada a su nombre. Con 3 personas basta dividir la pizza entre 2; el caso a diseñar es la mesa de cumpleaños de 10 personas, con muchos pedidos, donde está el problema real.

**Propuesta.**
- El mozo puede cargar una comanda a nombre de una persona, aunque la mesa use un solo dispositivo.
- La cuenta en vivo agrupa los ítems por persona, con un subtotal para cada una.
- Las personas son etiquetas dentro de la sesión, no cuentas de usuario.
- Un ítem se asigna entero a una persona, se reparte en partes iguales entre varias con `allocate` (los centavos suman exacto) o queda "de la mesa" y se divide entre todos.
- Asignar es opcional: lo no asignado se muestra como "sin asignar".
- El nombre elegido queda seleccionado mientras el mozo carga los ítems siguientes.
- Los comensales pueden reclamar o compartir ítems desde su propio celular.
- La mesa siempre puede volver a "dividir todo en partes iguales entre N".

**Decisiones abiertas.**
- Privacidad frente a cuenta-en-vivo R3: mostrar el estado de pago por persona revela quién pagó. Hay que decidir si se muestra, o si solo se ve lo pagado sin nombres.
- Dependencia de pago-en-mesa: ADR-009 admite un pago por pedido, todo o nada. Esta propuesta necesita pagos parciales o a nivel sesión.
- Qué pasa con la asignación de un ítem cuando ya está pagado o reservado (R3). Recomendado: bloquearla, para que no cambie el monto de nadie a mitad de un pago.
