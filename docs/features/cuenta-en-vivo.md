# cuenta-en-vivo

Etapa: 4 · Riesgo: alto

## 1. Objetivo
Que el comensal vea la cuenta de su mesa en el celular, al instante.

## 2. Alcance
- Pantalla Mi mesa con la cuenta como ticket: ítems, descuentos, consumo, pagado, en proceso y saldo.
- Marca de ítems ya pagados y de ítems del anfitrión bonificados.

## 3. Fuera de alcance
Cobro (pago-en-mesa).

## 4. Requisitos funcionales
- RF1. Cada ítem cargado, anulado o descontado aparece sin recargar.

## 5. Reglas de negocio
- R1. Solo se ve con acceso válido de la sesión.
- R2. Totales calculados en el servidor con pedidos-core.
- R3. No muestra quién pagó cada parte, solo qué está pagado.
- R4. Consumo − descuentos = pagado + en proceso + saldo, siempre.

## 6. Validaciones
No aplica.

## 7. Permisos
Comensal con acceso; personal con `orders.read`.

## 8. Estados y transiciones
No aplica.

## 9. Manejo de errores
Acceso revocado o sesión cerrada: la pantalla lo dice y vuelve a la carta.

## 10. Criterios de aceptación
Reglas con test; ítem cargado por el mozo aparece en el celular del comensal en menos de 2 segundos.

## 11. Escenarios de prueba
- Cierre de mesa con comensal mirando → pantalla de sesión cerrada.
- La respuesta no contiene datos de quién pagó.

## 12. Dependencias
mesas-y-sesiones, comandas-mozo.

## 13. Riesgos conocidos
Ninguno adicional.

## 14. Decisiones pendientes
Ninguna.
