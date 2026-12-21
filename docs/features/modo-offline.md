# modo-offline

## 1. Objetivo
Que el mozo siga trabajando cuando la red del bar se corta o anda mal, sin perder ni duplicar comandas. Decisión técnica: `docs/decisiones/ADR-015-modo-offline-mozo.md`.

## 2. Alcance
Solo las pantallas del mozo (`/mozo` y `/mozo/mesa/[id]`): abrir la app, ver mesas y carta, abrir mesas y cargar comandas.

## 3. Fuera de alcance
- Cocina, panel y pantallas del comensal: siguen necesitando internet.
- Cobrar, cerrar, entregar, anular, descontar y cambiar comensales o la referencia sin conexión.
- Que la comanda llegue a la cocina sin internet: sale cuando el celular vuelve a tener red.

## 4. Requisitos funcionales
- RF1. Una comanda se guarda en el celular antes de mandarse. Sale sola cuando hay conexión, en el orden en que se tomó.
- RF2. Con conexión el mozo ve lo de siempre. Si el servidor no contesta en 4 segundos, puede seguir: la comanda queda "Por enviar".
- RF3. Se puede abrir una mesa sin conexión y cargarle comandas. Al volver se abre para todos y las comandas van a esa mesa.
- RF4. La app se puede abrir o recargar sin conexión y muestra lo último que vio, con la hora.
- RF5. Lo que el servidor rechaza queda en "No salió: hay que revisar" con el motivo hasta que el mozo decide.
- RF6. La cocina ve "Tomada a las HH:MM, llegó tarde por la conexión" si la comanda esperó un minuto o más.

## 5. Reglas de negocio
- Una comanda nunca se borra sola: se confirma, se corrige o el mozo la descarta con una confirmación.
- Repetir un envío no duplica: cada comanda y cada apertura tienen su clave (`claveEnvio`, `claveApertura`).
- Una comanda demorada nunca cae en la gente siguiente de la mesa: viaja con su sesión.
- Precios, promos y agotados los decide el servidor **cuando la comanda llega**, no cuando se tomó.
- Solo se puede "Volver a editar" lo que seguro no salió del celular.

## 6. Permisos
Los de siempre, y los vuelve a verificar el servidor al recibir. Sin conexión, el celular usa la última persona que entró, hasta 24 horas después de la última vez que estuvo conectado.

## 7. Datos en el celular
- `sinred:datos:*`: última carta, mesas e ítems. Se borran al salir o si entra otra persona.
- `sinred:cola`: lo que falta enviar. No se borra al salir (se avisa antes) y lo manda quien vuelva a entrar en ese celular.
- Service worker: una copia de la pantalla del mozo, sin datos.

## 8. Manejo de errores
| Caso | Qué pasa |
| --- | --- |
| La mesa se cerró, o se cerró y se abrió para otra gente | "No salió". Con la mesa abierta: "Pasar a la comanda" |
| Producto agotado o quitado de la carta | "No salió" con el nombre del producto. No entra nada de esa comanda |
| Otro mozo ya abrió la mesa | "No se pudo abrir"; sus comandas quedan para pasar a la mesa abierta |
| El servidor recibió pero la respuesta se perdió | Se vuelve a preguntar con la misma clave; no se duplica |

## 9. Criterios de aceptación
Cubiertos por `lib/sin-conexion/*.test.ts`, `convex/modoOffline.test.ts` y `e2e/modo-offline.spec.ts`.

## 10. Limitaciones conocidas
- Cada celular tiene que haber entrado al menos una vez con conexión, y quedarse unos segundos en la pantalla del mozo.
- Lo guardado vive en ese celular: si se borran los datos del navegador o se rompe, lo que no salió se pierde.
- Si una promo por horario termina durante el corte, la comanda entra sin esa promo.
- Dos celulares sin conexión no se ven entre sí.

## 11. Dependencias
comandas-mozo, mesas-y-sesiones, cocina-y-barra, roles-y-acceso, project-scaffold.
