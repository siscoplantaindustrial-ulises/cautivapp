# Testing

Ninguna feature está terminada sin pruebas. Las reglas de cada spec tienen al menos un test; los escenarios de prueba de la spec son la lista mínima.

## Herramientas

- Unitarias: Vitest, para funciones de dominio puras (dinero, estados, permisos, promociones).
- Backend: `convex-test`, para queries, mutations, permisos y reglas contra una base en memoria.
- End-to-end: Playwright, para los flujos principales en viewport de celular y de escritorio.
- Pagos: credenciales de prueba de Mercado Pago en staging y webhooks simulados en tests.

## Tipos de prueba obligatorios

| Tipo | Qué cubre |
| --- | --- |
| Unitarias | Cálculos, validaciones, transiciones de estado |
| Integración | Interacción entre módulos y con la base |
| End-to-end | Flujos completos desde la interfaz |
| Seguridad | Permisos, abuso |
| Concurrencia | Mutaciones simultáneas sobre mesas, pagos, cupos y stock |

## Pruebas comunes a todas las features

- Un usuario sin sesión no puede leer ni modificar nada que no sea público.
- Un usuario sin el permiso requerido es rechazado en el servidor.
- Las entradas inválidas devuelven un error de dominio claro, sin detalles internos.

## Amenazas a probar

Acceso a otra mesa cambiando identificadores, reutilización de sesiones cerradas, fuerza bruta sobre códigos de mesa, manipulación de precios, duplicación de pagos, repetición de webhooks, manipulación de descuentos, cupones vencidos o reutilizados, escalamiento de privilegios, recibos ajenos.

## Pruebas financieras

Conjunto fijo con resultados esperados escritos a mano:

- $100,00 entre 3 → 33,34 + 33,33 + 33,33.
- $10.000,00 entre 3 → 3.333,34 + 3.333,33 + 3.333,33.
- 15 % de descuento sobre una cuenta de varios ítems: la suma del reparto es exactamente el descuento.
- Dos pagos concurrentes sobre el mismo saldo: uno se rechaza o se ajusta, nunca se cobra de más.
- Devolución parcial: saldos, caja y reportes cuadran.
- Cuenta con saldo pendiente después de un cobro parcial.
- Webhook repetido y webhook tardío.
- Escenarios de pago-en-mesa (spec §11: partes iguales, pagos simultáneos, reserva vencida, pago tardío con excedente, cobro manual con doble toque, anulación): cubiertos por `convex/pagosMesa*.test.ts`.

Invariante en todos: consumo − descuentos = cobrado − devuelto + en proceso + saldo pendiente (el saldo puede ser negativo: crédito de la mesa). La propina queda fuera de la ecuación de venta.

## Criterios de terminado

1. Cumple el alcance de la spec y sus reglas.
2. Validaciones y permisos en el servidor, identidad y permisos probados.
3. Tests automatizados de reglas y escenarios en verde.
4. Manejo de errores y estados visibles en la interfaz (cargando, vacío, error).
5. Probado a mano en los dispositivos del rol.
6. No rompe lo existente (suite completa en verde).
7. Documentación actualizada si cambió una regla.

Las features de riesgo alto además pasan revisión humana de cada escenario financiero o de seguridad antes de habilitarse en producción.
