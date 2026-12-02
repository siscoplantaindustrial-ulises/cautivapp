# Diseño

Un bodegón argentino con identidad propia, no un template: papel envejecido y kraft, bordó como color de acción, madera oscura con luz ámbar, títulos en serif de display, grabados de la pampa y fotos de ambiente. La referencia son las imágenes del dueño (`odd/tasks/rediseno-ui.md`, S6–S13): muestran conceptos, no diseños definitivos; no se copian sus textos ni datos.

## Climas (fijos)

- **Día** (por defecto, `<html data-clima="dia">`): pantallas del comensal, contenido del panel, ingreso y errores. Papel envejecido.
- **Noche**: cualquier elemento marcado `data-clima="noche"` cambia todo su subárbol a la paleta oscura y pinta su propio fondo (madera oscura). Se usa en la barra lateral del panel, en la cocina y en `Portada`.

No hay cambio automático por la hora. Esto reemplaza la decisión anterior de usar siempre noche (17/11/2026).

## Colores (La Cautiva)

Los valores viven en `bars/la-cautiva/theme.ts`, no en los componentes. Los componentes usan tokens semánticos (`bg-accent`, `text-on-accent`, ...).

| Token | Día | Noche |
| --- | --- | --- |
| `bg` | `#EDE2CC` papel crema | `#1F1511` madera casi negra |
| `surface` (tarjetas) | `#F8F1E3` | `#2E211A` |
| `text` | `#2A1A12` marrón casi negro | `#EFE4D0` crema |
| `text-muted` | `#6B5443` | `#C4AD8C` |
| `primary` (precios, íconos y resaltes de texto; no rellena botones) | `#6E1F1F` bordó, texto `#F8F1E3` | `#E0A040` ámbar, texto `#1F1511` |
| `accion` / `on-accion` (relleno de botones, pestañas y píldoras activas) | `#6E1F1F` bordó, texto `#F8F1E3` | `#9B2F2F` bordó levantado para madera, texto `#F8F1E3` |
| `accent` (estados y detalles: insignias, estrellas, resaltes) | `#935B05` ámbar tostado | `#E0A040` ámbar |
| `on-accent` (texto sobre `accent`) | `#FBF5E8` | `#1F1511` |
| `danger` | `#A3261F` | `#EC7A70` |
| `success` | `#2C6449` | `#6FBF8F` |
| `info` | `#285F8F` | `#7DB3E3` |
| `ornament` (filetes y adornos; solo gráfico) | `#8C6A4A` | `#B08A5E` |

**Acción y estado**: la acción (botón principal, flecha de avance, pestaña o píldora activa, "+") es siempre bordó, en día y en noche: `bg-accion text-on-accion`. El ámbar es para estados y detalles (`accent`, insignias, `text-primary` en precios y resaltes); nunca rellena un botón. Todos los pares de texto y fondo superan 4,5:1, incluidos `on-accent` sobre `accent` y `on-accion` sobre `accion`. `ornament` y `accent` sobre `bg` y `surface` superan 3:1 (gráfico): `ornament` no se usa para texto; `accent` solo como texto cuando va sobre su par `on-accent`. `rule` es el hilo fino (22 % del texto). Todo en `lib/brand/contrast.test.ts`. Si se agrega un color, se calcula su contraste antes de usarlo.

## Tipografía

- **DM Serif Display** (`font-display`, variable `--font-display`; normal e itálica, un solo peso): todos los títulos (`.cartel`) y el Logotipo. No se fuerza negrita.
- **Archivo** (`font-sans`): datos, formularios, botones y precios. `.rotulo` es la etiqueta chica en mayúsculas espaciadas.
- **Alegreya** (`font-serif`): solo itálicas descriptivas y textos de apoyo.
- Texto base de 17 px o más. Precios con cifras tabulares (`.cifras`).

## Materiales (CSS en `app/globals.css`)

- **Papel envejecido** (día, el fondo de la página): viñeta cálida, manchas tenues (foxing) con gradientes radiales y fibra de papel con ruido.
- **`.papel`** y **`.filete`** (iguales): tarjeta crema con borde fino, borde interior más oscuro y sombra suave. En noche son paneles de madera.
- **`.kraft`**: tarjeta de papel kraft, beige más cálido con fibra más marcada.
- **Madera oscura** (noche): veta con gradientes repetidos y ruido, y un halo ámbar de lámpara arriba.
- **`.insignia`**: píldora ámbar (`accent`/`on-accent`). Las constantes de clases son `insignia` (neutra) e `insigniaAcento` (ámbar) en `components/acceso/estilos.ts`.
- Un `[data-clima]` anidado pinta su propio fondo y color de texto.

## Formas y controles

- Esquinas suaves: `rounded-md` vale 0,75 rem, las tarjetas usan `rounded-2xl` y los botones `rounded-xl`.
- `botonPrincipal`: bordó (`accion`, también en noche) lleno con un brillo interior leve; `botonSecundario`: sobre crema con borde fino (`components/pagina-aviso.tsx`). Campos (sans, sobre crema), `botonPeligro`, `etiqueta`, `tarjeta` (= `.papel`) e insignias: `components/acceso/estilos.ts`.
- Pestañas y categorías en forma de píldora; la activa va llena.

## Adornos (con moderación)

Todo es SVG hecho a mano en `currentColor` (usar `text-ornament`), `aria-hidden`, que escala con el ancho. Un adorno por pantalla o por tarjeta, no más.

- `Grabado` (`components/ornamentos/grabado.tsx`): grabado de paisaje pampeano para el borde inferior de portadas, tarjetas y paneles, con baja opacidad (30 % por defecto). `<Grabado variante="llanura" | "rancho" className="absolute inset-x-0 bottom-0" />`. `llanura`: llanura ondulada, ombú, molino, alambrado y pasto. `rancho`: rancho de adobe con techo de paja y un árbol.
- `Guarda` de corte (`components/guarda.tsx`): filete doble con rombo y volutas, que separa secciones. `Guarda` de progreso: la guarda pampa escalonada que cuenta pasos (avance de un pedido, puntos).
- `Esquinas` (`components/ornamentos/esquinas.tsx`): florones en las cuatro esquinas de una tarjeta `relative`. `<Esquinas />`.
- Logotipo (`components/logotipo.tsx`): el nombre del bar en DM Serif Display, mayúsculas y tracking amplio, con filetes y flechas a los lados y un floron debajo. Es provisorio hasta que llegue el logo final y es el único lugar a reemplazar. `enLinea` y `sm` van sin adornos.

## Fotos de ambiente

- Se registran en `bars/<bar>/theme.ts` como `fotos: { portada, carta, bodegon, parrilla }`, rutas públicas `/bars/la-cautiva/fotos/<slot>.jpg`. Son fotos libres provisorias, con sus créditos en `public/bars/la-cautiva/fotos/CREDITOS.md`. Si un archivo falta, no se rompe nada: queda la madera oscura.
- `Portada` (`components/portada.tsx`): banda con la foto de fondo (cover, decorativa), un degradé vertical (claro arriba, fuerte solo donde va el texto, con un leve tinte cálido) para que la foto mande y el texto crema supere 4,5:1; con `centrado` el texto va a media banda y se oscurece el centro en vez de la base, más una sombra suave de texto, título opcional (serif de display, el nivel de encabezado lo elige quien la usa), subtítulo en itálica y `children`. `<Portada foto={theme.fotos.portada} titulo="..." subtitulo="..." nivel={1} centrado>` (`centrado` es opcional)..
- Las fotos de platos son las de la carta; las de ambiente no las reemplazan.

## Reglas de pantalla

- Público de todas las edades: botones de acción de 48 px de alto, píldoras y pestañas de 44 px como mínimo, cada tarea en tres toques o menos.
- Barra inferior del comensal: Hoy, Carta, Mi mesa, Take away, Mi cuenta. El ítem activo va en bordó (`text-primary` en día), con el ícono sobre una píldora.
- Panel: barra lateral oscura con íconos y contenido en papel. Cocina: pantalla oscura entera.
- La carta funciona sin fotos: nombre, descripción y precio. Con foto, la foto va a la izquierda de la tarjeta.
- Acciones dichas sin vueltas: "Llamar al mozo", "Pagar mi parte". Tono criollo donde no traba ("¡Marche!" al confirmar).
- Movimiento solo como respuesta a una acción. Respeta `prefers-reduced-motion`.

## Pantallas

- Comensal: Hoy, Carta, Plato, Mi mesa, Pedir, Reservar, Promos, Mi cuenta.
- Mozo: Mis mesas (con el botón "Voy" en la mesa que llama), Mesa.
- Panel: Hoy, Salón, Pedidos, Viandas, Reservas, Caja, Carta, Promos, Puntos, Clientes, Stock, Reportes, Usuarios, Configuración.
