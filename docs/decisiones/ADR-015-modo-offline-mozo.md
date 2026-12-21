# ADR-015: Modo sin conexión para el mozo

Estado: aceptada, 21/12/2026. Enmienda la parte de service worker de ADR-005.

## Contexto
La red del bar es inestable. ADR-005 definió una PWA sin modo offline y el procedimiento era papel. En la práctica, con un corte de más de un minuto el token de Convex vencía, `ConvexProviderWithClerk` devolvía `null` y el mozo quedaba en "sin sesión" hasta recargar.

## Problema
Que el mozo no pierda tiempo ni comandas, sin duplicarlas y sin que una comanda demorada caiga en la mesa equivocada.

## Alternativas
1. Base local sincronizada (RxDB, Replicache): resuelve más de lo que hace falta y duplica las reglas del servidor en el celular.
2. Confiar en la cola en memoria de Convex: se pierde al recargar o cerrar la app.
3. Cola propia guardada en el celular más copia de lectura.

## Decisión
Alternativa 3, solo para `/mozo`.

- **Cola** (`lib/sin-conexion/cola.ts`, `envio.ts`) en `localStorage`. Todo envío pasa por ella, con o sin conexión: hay un solo camino. Se envía de a uno y en orden, con la clave de idempotencia de cada envío.
- **Servidor**: `mesas:abrir` acepta `clave`; `comandas:enviar` acepta `sessionId` (rechaza si la mesa cambió de gente) y `demoraMs`. Son opcionales: una versión anterior del front sigue funcionando.
- **Sesión** (`lib/sin-conexion/token.ts`): si no se puede renovar el token por falta de red, se espera en vez de dar por cerrada la sesión.
- **Lectura** (`components/sin-conexion/use-consulta.ts`): las consultas del mozo guardan su última respuesta.
- **Service worker**: guarda una copia de `/mozo` y sus archivos. Red primero; la copia se usa si la red falla, tarda 4 segundos o devuelve 5xx. Las dos pantallas del mozo son el mismo documento y se navegan sin red (`history.pushState`).
- **Vuelta rápida** (`components/sin-conexion/vuelta-rapida.tsx`): sin conexión se pregunta al servidor cada 3 segundos; cuando contesta, Convex se reconecta en el momento en vez de esperar hasta 24.

## Justificación
El servidor sigue siendo el único que decide precios, promos, stock y permisos. No suma dependencias.

## Consecuencias
- Cobrar, cerrar, entregar y anular siguen necesitando conexión: con dos celulares sin red, permitirlo daría cuentas distintas.
- El backend se despliega antes que el front, o junto con él.
- Cambiar la forma de lo guardado exige leer también la forma anterior (`leerCola`).
- La copia de `/mozo` no puede llevar datos: es igual para todos.
