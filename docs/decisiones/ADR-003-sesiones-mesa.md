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

## Enmienda (24/11/2026): ingreso habilitado por el mozo, sin código

Decisión del dueño, después de probar con dos celulares. Tipear el código es una fricción alta para gente mayor, así que el código de 6 dígitos se eliminó.

- El QR impreso sigue fijo y aleatorio (R1). Escanearlo con la mesa abierta crea un pedido de ingreso para ese dispositivo, con un token aleatorio guardado hasheado.
- Cualquier miembro con `tables.open` acepta o rechaza el pedido. Recién al aceptarlo el token da acceso a la sesión (R5, R8).
- El mozo que abrió la mesa recibe un push, como máximo uno por minuto por mesa, y la mesa se marca en Mis mesas.
- Límites: un pendiente por dispositivo y sesión, 10 pendientes por sesión y vencimiento a los 10 minutos.
- Riesgo residual: alguien con una foto del QR puede llenar los pendientes de una mesa abierta. Los comensales reales ven "llamá al mozo", y el mozo rechaza lo que no reconoce. No puede entrar sin que un mozo acepte.
- Ya no se usan: el código hasheado, regenerar el código (R6), el bloqueo por 5 códigos incorrectos (R4) y el límite por dispositivo de intentos.

Detalle: `odd/tasks/mesas-y-sesiones.md` (L10–L12).

## Enmienda (28/12/2026): ingreso directo al escanear

Decisión del dueño: esperar al mozo es fricción. Escanear el QR de una mesa abierta da acceso en el momento.

- El acceso sigue siendo un token aleatorio por dispositivo, guardado hasheado, que solo sirve para esa sesión y termina al cerrarla.
- Al cerrar la mesa se borran los nombres, la referencia y los textos de los llamados. Los pedidos y pagos quedan para la contabilidad.
- El mozo puede revocar un dispositivo; no vuelve a entrar en esa sesión hasta que lo permita.
- Riesgo aceptado: quien tenga una foto del QR, o haya estado antes en la mesa, puede entrar mientras esté abierta y ver la cuenta. Se mitiga con "Revocar" y con el tope de 50 dispositivos. El bloqueo es por navegador: borrar sus datos lo evita.

## Enmienda (29/12/2026): escanear abre la mesa

Decisión del dueño: la traba no era escanear, sino que nada funcionara hasta que el mozo abriera la mesa y cargara los comensales.

- Escanear el QR de una mesa libre abre la sesión y da acceso. Queda sin `abiertaPor` y sin `comensales`, y se audita como `tables.open` sin usuario.
- La cantidad de comensales es opcional también para el mozo. Sin ella, los nombres y las partes iguales llegan hasta 30.
- Si el mozo abre una mesa que ya se abrió por QR (a la vez, o sin conexión), la toma: misma sesión, mismos celulares.
- Cerrar la mesa sigue borrando lo de quienes estuvieron (R13). La sesión siguiente empieza en blanco.
- Riesgo aceptado: con una foto del QR se puede ocupar una mesa libre y llamar al mozo desde afuera. "Revocar" dura lo que dura la sesión: tras cerrar la mesa, ese celular puede volver a abrirla. En una mesa libre no hay cuenta ajena que ver.

### Clave de la mesa (elegida por el dueño)

Con al menos un ítem sin anular, un celular que nunca estuvo en esa sesión necesita la clave: 5 caracteres alfanuméricos sin 0, 1, I, L ni O (31^5, unos 28,6 millones). La ven los comensales que ya están adentro y el mozo. No se pide en una mesa sin consumo, así nadie espera al mozo para sentarse.

- Se guarda legible, a diferencia del código original, porque hay que mostrarla toda la sentada. Se borra al cerrar.
- 30 claves equivocadas en 10 minutos frenan los ingresos nuevos de esa mesa por ese rato; quien ya está adentro no se entera. El límite es por sesión porque el identificador del celular lo elige el cliente.
- Revocar un celular cambia la clave, así borrar los datos del navegador ya no alcanza para volver.
- Queda sin cubrir: quien entró con una foto del QR antes del primer pedido sigue adentro hasta que lo revoquen, y alguien con el QR puede provocar el bloqueo de 10 minutos.

Otras mitigaciones evaluadas, sin implementar:
2. Cierre automático de mesas abiertas por QR sin pedidos, llamados ni mozo después de un rato. Limpia mesas fantasma; no impide entrar.
3. Ubicación del celular al escanear: frena a quien está lejos, pero pide un permiso, falla en interiores y se puede falsear. Serviría como aviso al mozo, no como bloqueo.
4. QR que cambia (pantalla o NFC dinámico por mesa): lo más firme, con costo de hardware.
