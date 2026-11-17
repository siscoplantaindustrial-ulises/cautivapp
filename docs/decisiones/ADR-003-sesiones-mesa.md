# ADR-003: Sesiones de mesa

Estado: aceptada, 16/11/2026

## Contexto
El comensal ve la cuenta y paga desde su celular sin cuenta. Si bastara el número de mesa, cualquiera podría ver o pagar la cuenta de otra.

## Problema
Cómo unir un dispositivo a su mesa, y solo a la suya, sin fricción.

## Alternativas
1. Número de mesa solo.
2. QR distinto por cada sentada, impreso o mostrado en pantalla.
3. El primer comensal aprueba a los demás.
4. QR fijo por mesa con identificador aleatorio + código por sentada.

## Decisión
Alternativa 4, con código de 6 dígitos.

## Justificación
- La foto del QR no sirve sin el código vigente, y el código no sirve sin el QR de esa mesa.
- No exige imprimir nada por sentada (descarta la 2) ni traba las mesas grandes (descarta la 3).
- 6 dígitos en lugar de 4 dan más margen contra adivinación con un costo mínimo de tipeo.

## Consecuencias
- El código se guarda hasheado y se muestra solo al mozo.
- Cinco intentos fallidos por sesión bloquean el ingreso 10 minutos y avisan al mozo.
- Cada dispositivo recibe un acceso propio, revocable, que vence con la sesión. El código nunca se usa como credencial permanente.
- Regenerar el código invalida el anterior; cerrar la mesa revoca todos los accesos.
