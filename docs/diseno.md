# Diseño

Dos climas, como el bar: papel de almacén al mediodía y madera con luz ámbar de noche. Hoy la app se muestra siempre en noche (decisión del dueño, 17/11/2026); la paleta de día queda definida pero sin uso.

## Colores (La Cautiva)

Los valores viven en `bars/la-cautiva/theme.ts`, no en los componentes. Los componentes usan tokens semánticos.

| Token | Noche | Día |
| --- | --- | --- |
| `bg` | `#2A1A12` quebracho | `#EBDDC3` papel |
| `surface` | `#3A2619` | `#F6EEDC` |
| `text` | `#EBDDC3` | `#2A1A12` |
| `text-muted` | `#C9B08A` | `#6B5443` |
| `primary` (botón principal, precios) | `#E3A23A` ámbar, texto `#2A1A12` | `#2A1A12`, texto `#EBDDC3` |
| `danger` | `#E86D64` | `#A92C25` |
| `success` | `#6FBF8F` | `#2C6449` |
| `info` (fechas patrias, avisos) | `#74ACDF` | `#285F8F` |
| `ornament` (guarda pampa, punzó; solo gráfico) | `#D4483B` | `#A3221B` |

Todos los pares de texto y fondo superan 4,5:1. `ornament` no se usa para texto: es gráfico y supera 3:1 sobre `bg` y `surface`. Si se agrega un color, se calcula su contraste antes de usarlo.

## Tipografía

- **Archivo** (variable, ancho y peso): títulos e interfaz. Condensada y negra para carteles; ancho normal para botones y precios.
- **Alegreya**: descripciones de platos e historias. Su itálica reemplaza a las letras manuscritas de los flyers.
- Texto base de 17 px o más. Precios con cifras tabulares.

## Adorno

La guarda pampa es el único adorno y siempre informa algo: avance de un pedido, progreso de los puntos, corte entre secciones. Se hace en SVG, en punzó, papel y quebracho.

## Reglas de pantalla

- Público de todas las edades: botones de 48 px de alto, cada tarea en tres toques o menos.
- Barra inferior del comensal: Hoy, Carta, Mi mesa, Pedir, Mi cuenta. "Mi mesa" se enciende en ámbar con una sesión activa.
- La cuenta se muestra como un ticket de papel, también de noche.
- La carta funciona sin fotos: nombre, descripción y precio.
- El panel del dueño es claro, denso y sin texturas.
- Acciones dichas sin vueltas: "Llamar al mozo", "Pagar mi parte". Tono criollo donde no traba ("¡Marche!" al confirmar).
- Movimiento solo como respuesta a una acción. Respeta `prefers-reduced-motion`.

## Pantallas

- Comensal: Hoy, Carta, Plato, Mi mesa, Pedir, Reservar, Promos, Mi cuenta.
- Mozo: Mis mesas, Mesa, Llamados.
- Panel: Hoy, Salón, Pedidos, Viandas, Reservas, Caja, Carta, Promos, Puntos, Clientes, Stock, Reportes, Usuarios, Configuración.
