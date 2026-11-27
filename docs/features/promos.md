# promos

Etapa: 5 · Riesgo: alto

## 1. Objetivo
Promociones automáticas por día, horario y producto, calculadas en el servidor.

## 2. Alcance
- Promo: nombre, tipo (porcentaje, monto, 2x1), valor, alcance (producto, categoría, cuenta), vigencia, días, horario, canales, acumulable, límite de usos.
- Aplicación automática en pedidos y cuentas.
- Sección Promos para el comensal.

## 3. Fuera de alcance
Cupones de código público.

## 4. Requisitos funcionales
- RF1. CRUD de promos en el panel.
- RF2. Ver qué promo se aplicó en cada ítem.

## 5. Reglas de negocio
- R1. El motor corre en el servidor y es una función pura testeable.
- R2. Una promo no acumulable no se combina con otra; si hay varias aplicables, gana la de mayor beneficio para el cliente.
- R3. Se evalúa con el horario del bar al momento de cargar el ítem.
- R4. Una promo vencida no altera pedidos donde ya se aplicó.
- R5. Ítems del anfitrión bonificados no reciben promos. El beneficio del anfitrión ya existe (reservas, descuento del 100 % por ítem con `origen: anfitrion`).

## 6. Validaciones
Vigencia coherente; porcentaje 1–100.

## 7. Permisos
`promos.manage`.

## 8. Estados y transiciones
`borrador` → `activa` → `pausada` ↔ `activa`; `activa` → `vencida`.

## 9. Manejo de errores
Promos en conflicto mal configuradas: aviso al guardar.

## 10. Criterios de aceptación
Reglas con test.

## 11. Escenarios de prueba
- Promo de martes 20 a 23 h aplicada a las 22:59 y no a las 23:01.
- Dos promos no acumulables → gana la mayor.

## 12. Dependencias
pedidos-core.

## 13. Riesgos conocidos
Configuración errónea que regala producto: vista previa al guardar.

## 14. Decisiones pendientes
Si las promos se acumulan entre sí y con descuentos puntuales (por defecto, no).
