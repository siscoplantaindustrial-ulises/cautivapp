# Diseño

Un bodegón argentino con identidad propia, no un template: fondo negro liso, tarjetas amarillas con texto negro, dorado como color de acción y de selección, madera oscura con luz ámbar para la portada, una sola tipografía serif (Libre Baskerville), fotos de ambiente. La referencia son las imágenes del dueño (`odd/tasks/rediseno-ui.md`, S6–S13): muestran conceptos, no diseños definitivos; no se copian sus textos ni datos.

## Climas (fijos)

- **Día** (por defecto, `<html data-clima="dia">`): toda la app: pantallas del comensal, panel (incluida su barra lateral), cocina, ingreso y errores. Fondo negro `#0A0A0A` liso, texto claro, tarjetas amarillas.
- **Noche**: cualquier elemento marcado `data-clima="noche"` cambia todo su subárbol a la paleta oscura y pinta su propio fondo (madera oscura). Se usa solo en `Portada` (banda con foto).

No hay cambio automático por la hora. Esto reemplaza la decisión anterior de usar siempre noche (17/11/2026).

## Colores (La Cautiva)

Los valores viven en `bars/la-cautiva/theme.ts`, no en los componentes. Los componentes usan tokens semánticos (`bg-accion`, `text-on-accion`, ...).

| Token | Día | Noche |
| --- | --- | --- |
| `bg` | `#0A0A0A` negro (fondo de toda la app) | `#1F1511` madera casi negra |
| `surface` (superficie sin tarjeta: botones y campos sobre el negro) | `#1A1714` | `#2E211A` |
| `text` | `#F3EBDD` crema | `#EFE4D0` crema |
| `text-muted` | `#BDB3A3` | `#C4AD8C` |
| `primary` (precios, enlaces, foco; no rellena botones) | `#DDB03F` dorado, texto `#0A0A0A` | `#E0A040` ámbar, texto `#1F1511` |
| `accion` / `on-accion` (relleno de botones de acción, pestañas y píldoras activas) | `#DDB03F` dorado, texto `#0A0A0A` | `#9B2F2F` bordó levantado para madera, texto `#F8F1E3` |
| `accent` (estados y detalles: insignias, estrellas, resaltes) | `#E0A565` cobre | `#E0A040` ámbar |
| `on-accent` (texto sobre `accent`) | `#0A0A0A` | `#1F1511` |
| `danger` | `#FF8F85` | `#EC7A70` |
| `success` | `#8FD6AA` | `#6FBF8F` |
| `info` | `#92C8F0` | `#7DB3E3` |
| `ornament` (filetes y adornos; solo gráfico) | `#A08466` | `#B08A5E` |
| `barra` (barra lateral del panel y su barra de abajo, con su cajón) | `#DDAF3D` | `#DDAF3D` |
| `on-barra` (texto sobre `barra`) | `#0A0A0A` | `#1F1511` |
| `seleccion` (botones, pestañas y navegación seleccionados) | `#DDB03F` dorado | `#DDAF3D` |
| `on-seleccion` (texto e íconos sobre `seleccion`) | `#0A0A0A` | `#1F1511` |
| `tarjeta` (fondo de tarjeta: `.papel`, `.filete`, `.kraft`) | `#DDB03F` amarillo | `#2E211A` |
| `on-tarjeta` (texto sobre la tarjeta) | `#0A0A0A` | `#EFE4D0` |
| `on-tarjeta-muted` (descripciones y subtítulos sobre la tarjeta) | `#3D3A33` gris oscuro | `#C4AD8C` |
| `danger-tarjeta` / `success-tarjeta` / `info-tarjeta` (estados dentro de una tarjeta) | `#741812` / `#174A2C` / `#15396A` | `#EC7A70` / `#6FBF8F` / `#7DB3E3` |

**Acción y estado**: la acción (botón principal, flecha de avance, "+") es dorada con texto negro: `bg-accion text-on-accion`. Lo seleccionado (`seleccion`, `botonSeleccionado`, pestañas, navegación activa, chips) es dorado lleno con texto e íconos `on-seleccion`; lo no seleccionado es superficie oscura con filete (`border-rule`), así que la diferencia es el relleno. En la barra lateral del panel (`barra`, dorada) lo seleccionado lleva además un contorno oscuro (`ring-on-seleccion`), porque ahí el fondo es del mismo tono. En la barra de abajo del comensal (negra) el ícono seleccionado va en negro sobre su píldora dorada. El cobre (`accent`) es para estados y detalles; nunca rellena un botón. Todos los pares de texto y fondo superan 4,5:1, incluidos `on-accent` sobre `accent`, `on-accion` sobre `accion` y `on-seleccion` sobre `seleccion`. `ornament`, `accent` y `seleccion` sobre `bg` y `surface` superan 3:1 (gráfico). `rule` es el hilo fino (22 % del texto). Todo en `lib/brand/contrast.test.ts`. Si se agrega un color, se calcula su contraste antes de usarlo.

**Tarjetas amarillas (ámbito de tarjeta, `app/globals.css`)**: una tarjeta (`.papel`, `.filete`, `.kraft`, o cualquier contenedor que no sea control y lleve `bg-surface`) toma `tarjeta` como superficie y `on-tarjeta` como texto. Dentro de ella los tokens se invierten por herencia: la acción y la selección pasan a negro con texto dorado, el texto apagado pasa a gris oscuro (`on-tarjeta-muted`), los adornos a negro, y el `color` del propio elemento de la tarjeta se fija en `on-tarjeta` (sin eso, títulos y párrafos heredan el color de la página y no se remapean), y `danger`, `success` e `info` toman sus variantes `*-tarjeta` oscuras para leer sobre el amarillo. Los controles con `bg-surface` (botones, campos) toman la misma apariencia solo cuando están dentro de una tarjeta; sobre el negro conservan la superficie oscura. Quedan fuera las tarjetas de madera (noche) y la barra de abajo del comensal, que lleva la clase `sin-tarjeta`. Los pares de la tarjeta están en `lib/brand/contrast.test.ts`.

**Barra lateral (`.barra`, `app/globals.css`)**: dentro de la barra, los tokens de texto, superficie y adorno apuntan a `on-barra`, así las clases compartidas (`text-text`, `hover:bg-surface`) leen oscuro sobre dorado sin cambiarlas una por una.

## Tipografía

- **Libre Baskerville** es la única tipografía de la app (`font-sans`, `font-serif` y `font-display` apuntan a la misma variable `--font-libre-baskerville`, cargada en `app/layout.tsx` con `next/font/google`, pesos 400 y 700, normal e itálica).
- Títulos (`.cartel`) y logotipo en regular, sin negrita sintética. Los textos en negrita usan el 700 real.
- `.rotulo` es la etiqueta chica en mayúsculas espaciadas.
- Texto base de 17 px o más. Precios con cifras tabulares (`.cifras`).
- Libre Baskerville es más ancha que las fuentes anteriores: las etiquetas de la barra de abajo admiten hasta dos líneas (`line-clamp-2`) y no se fuerzan a una sola.

## Materiales (CSS en `app/globals.css`)

- **Fondo liso** (día, el fondo de la página): negro `#0A0A0A` sin viñeta ni manchas; queda solo un grano de fibra muy tenue.
- **`.papel`** y **`.filete`** (iguales): tarjeta amarilla (`tarjeta`) con texto negro, borde fino, borde interior más oscuro y sombra negra suave. En noche son paneles de madera.
- **`.kraft`**: tarjeta amarilla con fibra más marcada.
- **Madera oscura** (noche): veta con gradientes repetidos y ruido, y un halo ámbar de lámpara arriba.
- **`.insignia`**: píldora cobre (`accent`/`on-accent`). Las constantes de clases son `insignia` (neutra) e `insigniaAcento` (cobre) en `components/acceso/estilos.ts`.
- Un `[data-clima]` anidado pinta su propio fondo y color de texto.
- Las sombras son negras (no del color del texto), para que se lean sobre el fondo oscuro.

## Formas y controles

- Esquinas suaves: `rounded-md` vale 0,75 rem, las tarjetas usan `rounded-2xl` y los botones `rounded-xl`.
- `botonPrincipal`: dorado (`accion`, con texto negro) lleno con un brillo interior leve; `botonSecundario`: superficie oscura con borde fino (`components/pagina-aviso.tsx`). Campos (sobre superficie oscura, o sobre la tarjeta amarilla con borde negro fino), `botonPeligro`, `etiqueta`, `tarjeta` (= `.papel`) e insignias: `components/acceso/estilos.ts`.
- Pestañas y categorías en forma de píldora; la activa va llena en `seleccion` (`botonSeleccionado` en `components/pagina-aviso.tsx`).
- Clerk toma sus variables de `components/acceso/apariencia.ts`: `colorPrimary` es el dorado, el fondo del formulario es la superficie, el texto es el claro y la fuente es Libre Baskerville.

## Adornos (con moderación)

Todo es SVG hecho a mano en `currentColor` (usar `text-ornament`), `aria-hidden`, que escala con el ancho. Un adorno por pantalla o por tarjeta, no más.

- `Guarda` de corte (`components/guarda.tsx`): filete doble con rombo y volutas, que separa secciones. `Guarda` de progreso: la guarda pampa escalonada que cuenta pasos (avance de un pedido, puntos).
- `Esquinas` (`components/ornamentos/esquinas.tsx`): florones en las cuatro esquinas de una tarjeta `relative`. `<Esquinas />`.
- Logotipo (`components/logotipo.tsx`): el nombre del bar en mayúsculas con tracking amplio, con filetes y flechas a los lados y un floron debajo. Es provisorio hasta que llegue el logo final y es el único lugar a reemplazar. `enLinea` y `sm` van sin adornos.

## Fotos de ambiente

- Se registran en `bars/<bar>/theme.ts` como `fotos: { portada, carta, bodegon, parrilla }`, rutas públicas `/bars/la-cautiva/fotos/<slot>.jpg`. Son fotos libres provisorias, con sus créditos en `public/bars/la-cautiva/fotos/CREDITOS.md`. Si un archivo falta, no se rompe nada: queda la madera oscura.
- `Portada` (`components/portada.tsx`): banda con la foto de fondo (cover, decorativa), un degradé vertical (claro arriba, fuerte solo donde va el texto, con un leve tinte cálido) para que la foto mande y el texto crema supere 4,5:1; con `centrado` el texto va a media banda y se oscurece el centro en vez de la base, más una sombra suave de texto, título opcional (el nivel de encabezado lo elige quien la usa), subtítulo en itálica y `children`. `<Portada foto={theme.fotos.portada} titulo="..." subtitulo="..." nivel={1} centrado>` (`centrado` es opcional).
- Las fotos de platos son las de la carta; las de ambiente no las reemplazan.

## Reglas de pantalla

- Público de todas las edades: botones de acción de 48 px de alto, píldoras y pestañas de 44 px como mínimo, cada tarea en tres toques o menos.
- Barra inferior del comensal (negra): Hoy, Carta, Mi mesa, Take away, Mi cuenta. El ítem activo va en `seleccion` (dorado lleno) con el texto y el ícono en negro sobre una píldora.
- Panel: barra lateral `barra` (#DDAF3D) con íconos y texto oscuros; el ítem activo va en `seleccion` con su ícono negro. Su barra de abajo y el cajón de "Más" en el celular usan el mismo color. Contenido en negro con tarjetas amarillas. Cocina: en día, como el resto de la app.
- La carta funciona sin fotos: nombre, descripción y precio. Con foto, la foto va a la izquierda de la tarjeta.
- Acciones dichas sin vueltas: "Llamar al mozo", "Pagar mi parte". Tono criollo donde no traba ("¡Marche!" al confirmar).
- Movimiento solo como respuesta a una acción. Respeta `prefers-reduced-motion`.

## Escritorio (desde `lg`, 1024 px)

El celular manda; en la computadora se aprovecha el ancho con las clases `lg:`, `xl:` y `2xl:`, sin cambiar el diseño del celular.

- Comensal: la barra inferior pasa a ser un menú arriba (`Navegacion variante="superior"`). El contenido usa un ancho de lectura; la pantalla que necesita más lo pide con `data-ancho` en su contenedor.
- Mozo, Mis mesas: tablero con filtros (Todas, Para atender, Ocupadas, Libres) a la izquierda. A la derecha, una columna fija con el detalle de la mesa elegida, los listos para entregar y los pedidos de ingreso. Escape cierra el detalle. Las mesas libres van sin relleno, con borde punteado (`mesa-libre`).
- Mozo, Mesa: productos en grilla con categorías a la izquierda; opciones del plato, comanda y botón de envío siempre a la vista a la derecha.
- Panel, Carta: lista plana sobre el negro, sin tarjetas amarillas. Cada plato muestra foto, nombre, precio y disponibilidad; editar, variantes, ocultar y borrar van en un panel lateral, y las flechas de orden solo aparecen con «Cambiar orden».
- Panel: todas las pantallas siguen el patrón de Carta (ver «Pantallas del panel»).

## Mi mesa (comensal)

- Una cosa a la vez: arriba «Llamar al mozo», en el medio la cuenta, y «Falta pagar» con «Pagar» siempre fijos sobre la barra de abajo (en la computadora, al costado de la cuenta).
- Lo que no se usa siempre va en un `Desplegable` cerrado (`components/mesa-comensal/desplegable.tsx`): dividir por persona y recibos.
- Las tareas se abren en una hoja (`HojaOpciones`). El pago va en dos pasos, qué y con qué, con el botón del paso siempre a la vista. Tres formas de pago a la vista y el resto en «Más opciones».
- El estado del pago propio va primero, debajo del título. Los pedidos no se muestran dos veces.

## Pantallas del panel

Piezas en `components/panel/` (`piezas.tsx`, `dialogo.tsx`, `menu.tsx`). La referencia es `/panel/carta`.

- Lista plana sobre el negro, con filetes (`filaPanel`): sin tarjetas amarillas (`papel`, `tarjeta`, `kraft`, `bg-surface` en contenedores).
- `EncabezadoPanel` con el título y, a la derecha, el buscador y una sola acción principal dorada.
- La fila muestra solo lo que se mira para trabajar: nombre, dato clave y estado (`Estado`). El resto va al abrirla.
- Crear y editar: `PanelLateral`. Confirmar: `Ventana`. Acciones poco usadas: `Menu` («Opciones ⋯»).
- La acción del momento (aprobar, marcar listo, cobrar) queda a la vista en la fila: no se esconde lo que se usa todo el tiempo.
- Un solo color fuerte por fila. Secciones con `EncabezadoSeccion`; secciones con rutas, `PestanasRuta`; vistas, `PestanasVista`.
- Sin textos que expliquen lo que ya se ve.

## Pantallas

- Comensal: Hoy, Carta, Plato, Mi mesa, Pedir, Reservar, Promos, Mi cuenta.
- Mozo: Mis mesas (con el botón "Voy" en la mesa que llama), Mesa.
- Panel: Hoy, Salón, Pedidos, Viandas, Reservas, Caja, Carta, Promos, Puntos, Clientes, Stock, Reportes, Usuarios, Configuración.
