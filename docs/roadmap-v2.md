# Roadmap v2

Qué queda para la v2 de La Cautiva: lo que hoy figura como pendiente en el repo, más la feature nueva **ver la comida en 3D en vivo** (pedido del dueño, sin definir todavía). Las prioridades y tamaños son **sugerencias**; la decisión es del dueño.

- **Fecha:** 01/12/2026.
- **Estado de v1:** funcionalidad completa y mergeada salvo las features en pausa (abajo). En curso para v1, **no** son v2: B5 (T8, sector obligatorio en productos nuevos + aviso en la carta del panel), B6 (T9, ocultar en Roles los permisos de cupones y caja) y T7 (suite completa en verde), todos en `odd/tasks/blindaje-qa.md`.
- **Cómo leerlo:** tabla resumen → detalle por área → feature 3D → decisiones abiertas.
- **Tamaño:** S = días sueltos, M = una feature chica, L = feature grande con spec propia. Estimación gruesa, sin medir.

## Resumen

Prioridad: **A** = antes o justo después del lanzamiento, **B** = próxima etapa, **C** = cuando haya tiempo o dato.

| # | Item | Tipo | Prior. | Tam. | Fuente |
| --- | --- | --- | --- | --- | --- |
| V2-01 | Pantalla "Próximo show" en Hoy | feature | C | S | `docs/features/carta-publica.md:62`, `docs/features/carta-admin.md:11` |
| V2-02 | Recibo por pago parcial | feature | B | S | `docs/features/pago-por-items.md:20`, `odd/tasks/pago-por-items.md` S10 |
| V2-03 | Cupones | feature | C | M | `docs/features/promos.md:14`, `convex/_lib/catalog.ts:21`, `convex/schema.ts:583` |
| V2-04 | Pantalla Promos del comensal y rótulos en la carta | feature | C | S | `docs/features/promos.md:14` |
| V2-05 | Puntos (fidelización) | feature | C | L | `docs/features/puntos.md`, `docs/features/README.md` (en pausa) |
| V2-06 | **Ver la comida en 3D en vivo** (decidido: realidad aumentada) | feature | B | M (+ captura de modelos) | Pedido del dueño; `docs/producto.md:42`, `convex/schema.ts:390` |
| V2-07 | Aparato físico para llamar al mozo | feature | C | M | `docs/features/llamar-mozo.md:53-58`, `odd/tasks/llamar-mozo.md` S9 |
| V2-08 | Botón en el panel para sembrar sectores | deuda | B | S | `odd/tasks/cocina-y-barra.md` L16 |
| V2-09 | Mesas abiertas por días sin manejo de sesión vieja | hallazgo | A | S | `odd/tasks/blindaje-qa.md` L8 (B3) |
| V2-10 | Comanda del mozo pierde ítems con toques en el mismo tick | hallazgo | C | S | `odd/tasks/blindaje-qa.md` L8 (B4) |
| V2-11 | Límite por IP y relleno de pedidos de ingreso a mesa | deuda | C | M | `docs/features/mesas-y-sesiones.md:70`, `odd/tasks/mesas-y-sesiones.md` L13 |
| V2-12 | Cargar la carta real en staging | infra | A | S | `odd/tasks/carta-admin.md` T4 |
| V2-13 | Caja diaria | feature | B | L | `docs/features/caja-diaria.md`, `docs/features/pago-en-mesa.md:35` (R8) |
| V2-14 | Stock | feature | C | L | `docs/features/stock.md`, `docs/features/README.md` (en pausa) |
| V2-15 | Reportes | feature | B | M | `docs/features/reportes.md`, `docs/features/README.md` (en pausa) |
| V2-16 | Salón: error de servidor viejo junto al de validación | hallazgo | C | S | `odd/tasks/blindaje-qa.md` L8 (B2) |
| V2-17 | Mercado Pago en navegador real con pago real chico | calidad | A | S | `odd/tasks/blindaje-qa.md` L8, `docs/entornos.md` (A.5) |
| V2-18 | Validación fiscal y datos del bar en el recibo | infra | A | S | `docs/features/recibo-pdf.md:55-56`, `docs/producto.md` |
| V2-19 | Dominio propio e instancia de producción de Clerk | infra | A | M | `docs/entornos.md` ("Salida a producción", B; "Cuentas") |
| V2-20 | Pendientes de la salida a producción (cuentas, secretos, usuarios) | infra | A | M | `docs/entornos.md` (lista "Pendiente", A.1–A.7) |
| V2-21 | Procedimiento operativo ante caídas de internet | infra | B | S | `docs/producto.md` (Decisiones pendientes: Internet), `docs/arquitectura.md` |
| V2-22 | Logo en buena calidad | infra | C | S | `docs/features/project-scaffold.md:63`, `docs/producto.md` (Marca) |
| V2-23 | Revisión manual con datos reales en celular de la carta pública | calidad | A | S | `odd/tasks/carta-publica.md` L12 |
| V2-24 | Cierre del rediseño: T4 (verificación) y T12 (PRs) | calidad | A | S | `odd/tasks/rediseno-ui.md` T4, T12, L7 |
| V2-25 | Pedir desde la mesa | feature | C | L | Idea nueva elegida por el dueño |
| V2-26 | Botón "Agotado hoy" por plato | feature | B | S | Idea nueva elegida por el dueño |
| V2-27 | Cartelera de peñas | feature | B | M | Idea nueva elegida por el dueño |
| V2-28 | "A la gorra" digital para los músicos | feature | C | M | Idea nueva elegida por el dueño |
| V2-29 | Etiquetas y filtros de la carta | feature | B | S | Idea nueva elegida por el dueño |
| V2-30 | "Va bien con…" (maridaje) | feature | B | S | Idea nueva elegida por el dueño |
| V2-31 | Opinión de 1 toque al cerrar la mesa | feature | B | S | Idea nueva elegida por el dueño |
| V2-32 | Lista de espera con aviso | feature | C | M | Idea nueva elegida por el dueño |
| V2-33 | Mapa del salón en vivo | feature | B | M | Idea nueva elegida por el dueño |
| V2-34 | Cumpleaños en la reserva | feature | B | S | Idea nueva elegida por el dueño |
| V2-35 | Carta de temporada (fechas patrias) | feature | B | S | Idea nueva elegida por el dueño |
| V2-36 | "Hoy en vivo" para el dueño | feature | B | M | Idea nueva elegida por el dueño |
| V2-37 | Tarjeta de regalo | feature | C | M | Idea nueva elegida por el dueño |
| V2-38 | Pantalla "¿Qué hay de nuevo?" | feature | B | S | Idea nueva elegida por el dueño |

38 items. V2-06 nace de un pedido del dueño y no de una fuente previa del repo (el campo `modelo3dId` y `docs/producto.md:42` son antecedentes). V2-25 a V2-38 son ideas nuevas propuestas por el agente y elegidas por el dueño; solo se listan, sin calendario ni ciclos de lanzamiento.

## Comensal

- **V2-01 Próximo show.** La sección de Hoy no se muestra: no hay fuente de datos de shows. Hace falta decidir dónde se carga (panel) y qué muestra.
- **V2-02 Recibo por pago parcial.** Hoy hay recibo de take-away, viandas y cobros manuales (`docs/features/recibo-pdf.md:60`); el pago por ítems quedó sin recibo ("Todavía no", L2 de `odd/tasks/pago-por-items.md`). Cada pago parcial debería tener su recibo con solo lo que cubrió (R6).
- **V2-03 Cupones.** Hay permiso `coupons.redeem` y origen `"cupon"` en descuentos, pero no hay pantalla ni ruta (verificado: `app/` no tiene nada de cupones; solo el catálogo de permisos y el esquema). Las promos dejaron "cupones de código público" fuera. Depende de definir reglas junto con puntos (V2-05).
- **V2-04 Promos para el comensal.** Pantalla propia y rótulos de promo en la carta; también ver la promo por ítem en la cuenta. Hoy solo aparecen en Hoy.
- **V2-05 Puntos.** Spec escrita, sin código. Decisión abierta: tasa de suma, premios y vencimiento (`docs/features/puntos.md:59`). Arranca desactivado hasta definirlos.

## Personal: mozo, cocina, barra

- **V2-07 Aparato de llamado.** El botón en pantalla es temporal. El modelo ya guarda `origen: "dispositivo"` (reservado); falta el endpoint HTTP y la integración cuando el aparato esté armado.
- **V2-08 Sembrar sectores desde el panel.** Ningún botón del panel llama a `sectores:asegurar`; en dev se sembraron a mano. Relacionado con B5 (en curso para v1), pero ese cambio no agrega el botón (verificar al cerrar T8).
- **V2-09 Mesas abiertas por días (B3).** En dev una mesa llevaba 119 h abierta y sus ítems figuraban "Demorado" por días. Requiere decisión del dueño: ¿cierre automático, aviso o nada?
- **V2-10 Ítems perdidos en comanda (B4).** Solo ocurre si dos toques caen en la misma tarea de JS (a 30 ms de diferencia anda bien). Prioridad baja.
- **V2-11 Ingreso a mesa.** Convex no ve la IP del cliente, así que el límite por IP quedó pendiente. Riesgo residual: con una foto del QR se pueden llenar los 10 pedidos pendientes de una mesa abierta, una y otra vez.

## Panel y dueño

- **V2-12 Carta real.** `carta-admin` sigue "Pendiente" por la T4: falta la carta del dueño para cargarla en staging.
- **V2-13 Caja diaria.** Sin tareas ni código (pausada antes de empezar). Al volver, reactiva R8 de pago-en-mesa ("requiere caja abierta"). Decisiones: turnos reales, quién corrige cobros en efectivo, distribución de propinas (`docs/features/caja-diaria.md:58`).
- **V2-14 Stock.** En pausa; decisión: qué productos se controlan por unidades (`docs/producto.md`). `controlaStock` ya existe en `products` (`docs/modelo-datos.md:21`).
- **V2-15 Reportes.** En pausa. Se apoya en caja (V2-13) para propinas.
- **V2-16 Salón (B2).** Queda un error de servidor viejo al lado de uno nuevo de validación. Baja.

## Pagos

- **V2-17 Mercado Pago real.** Los pagos nunca se ejercitaron en un navegador real, solo con tests mockeados (`odd/tasks/blindaje-qa.md` L8). No es una feature: es una **verificación de lanzamiento**. Hacerla con credenciales productivas y un pago real chico (`docs/entornos.md`, A.5).
- **V2-18 Fiscal y datos del recibo.** El dueño valida con su contador antes del lanzamiento; dirección, CUIT y teléfono del bar están vacíos y el recibo los omite (`bars/la-cautiva/bar.ts`). La app no emite factura electrónica (fuera de alcance).

## Infra y plataforma

- **V2-19 Dominio y Clerk.** Ya hay dominio propio: producción pasa a una instancia de **producción** de Clerk (`pk_live`/`sk_live`) con el DNS en el dominio; staging sigue con la de desarrollo. Ver "Salida a producción", paso 1, de `docs/entornos.md`; después `CLERK_JWT_ISSUER_DOMAIN`, `SITE_URL`, dominio en Netlify y recrear usuarios.
- **V2-20 Pendientes de producción.** Secretos cargados por una persona, plan pago de Netlify (ADR-014), Mercado Pago en staging y producción, VAPID de producción, usuarios y roles en el Convex de producción. Las cuentas (Clerk, Convex, Netlify y GitHub `siscoplantaindustrial-ulises/cautivapp`) ya son de la empresa: ese punto quedó resuelto.
- **V2-21 Caídas de internet.** La contingencia está descrita (papel, pagos manuales, conciliación) pero el procedimiento operativo sigue como decisión pendiente.
- **V2-22 Logo.** Hoy hay logotipo tipográfico; falta el logo en buena calidad.

## Calidad

- **V2-23 Carta pública en celular.** Sin verificar con datos reales: lectura en celular chico de día y de noche, tarjeta sin foto, precio en vivo con edición en otra pestaña (`odd/tasks/carta-publica.md` L12).
- **V2-24 Cierre del rediseño.** T4 abierta (e2e y pantallas del personal sin ver) y T12 (PRs en orden pagos → usabilidad → rediseño). Verificar si T12 ya se completó; el repo no lo muestra.

## Feature 3D: ver la comida en 3D en vivo (V2-06)

**Palabras del dueño (textuales):** "ver la comida en 3D en vivo".

**Decisión del dueño (textual):** "seria la 2da opcion claro". **Alcance decidido: (b) realidad aumentada**: ver el plato a escala real sobre la mesa con la cámara del celular.

- El visor 3D interactivo (rotar/zoom, opción a) **no es un alcance aparte**: es el respaldo que los visores AR ya traen cuando el dispositivo no soporta AR.
- **Descartado:** (c) imagen en tiempo real del plato o la cocina (streaming). No es 3D y el dueño no la eligió.

**Antecedentes en el repo:** `docs/producto.md:42` ("La carta arranca sin fotos; se suman con el trabajo de 3D"). `products.modelo3dId` existe como `v.optional(v.string())`, "solo un campo por ahora" (`convex/schema.ts:378-390`). Las fotos viven en Convex File Storage (`products.fotoId`, `convex/fotos.ts`: jpg/png/webp, máx. 5 MB, permiso `products.write`). No hay visor, subida ni UI de 3D (verificado: no hay `model-viewer` ni `three` en `package.json`).

### Enfoque técnico: AR con `<model-viewer>`

`<model-viewer>` (web component) con un GLB cubre las tres vías con un solo elemento:

| Dispositivo | Vía de AR | Archivo |
| --- | --- | --- |
| iOS | AR Quick Look | USDZ |
| Android | Scene Viewer o WebXR | GLB |
| Sin AR (PC, celular viejo) | Visor 3D integrado (rotar/zoom) | GLB |

Descartado como base: three.js / react-three-fiber. Dan control total de escenas, pero la AR hay que armarla a mano y no hace falta para este alcance.

**A verificar antes de construir (no confirmado en el repo):** soporte de AR por navegador y modelo de celular que usan los clientes del bar; compatibilidad de `<model-viewer>` con Next.js 16 / React (se carga solo en cliente); si WebXR exige HTTPS (los previews de Netlify ya lo son); licencias, versiones y costos de herramientas. No se citan precios ni versiones.

**Escala real.** La AR solo sirve si el plato mide lo que mide. El GLB debe exportarse en metros y a escala 1:1 (un plato de 26 cm mide 0,26 en el modelo); `<model-viewer>` permite fijar la escala en AR, y conviene **bloquear el zoom en AR** para que no se agrande. Cada modelo se revisa contra el plato real. A verificar: cómo se comporta la escala del USDZ en Quick Look con un modelo bien dimensionado.

**Cómo capturar los platos:**

- **Fotogrametría con el celular** (apps tipo Polycam, Luma, RealityScan): es la vía principal. Pasos: plato fresco o de utilería, luz pareja, fondo neutro, vueltas completas a distintas alturas, limpiar la malla, fijar la escala con una medida real y exportar GLB y USDZ.
- Riesgos: comida brillante, húmeda o con vapor y los líquidos salen mal; el plato se enfría o se deshace durante la captura. Alternativa: modelado a mano o plato de utilería para los casos difíciles.
- Gaussian splatting: no es glTF estándar y no tiene AR resuelta en este flujo; no entra en v2.
- Pendiente: probar un plato real de La Cautiva antes de comprometerse con toda la carta.

**Peso y carga con el Wi-Fi del bar:**

- Meta a validar (no medida): un GLB de pocos MB por plato, malla simplificada, texturas reducidas, compresión (Draco/Meshopt), y el USDZ en el mismo orden.
- Carga **bajo demanda**: nada de 3D en la lista de la carta; el visor y el modelo se piden solo al tocar "Verlo en tu mesa", con el visor importado de forma diferida. El USDZ solo se descarga en iOS.
- Mostrar la foto (póster) mientras carga el modelo.
- Service worker (`public/sw.js`): decidir si cachea modelos (a verificar).

**Almacenamiento.** Convex File Storage, igual que las fotos. A verificar: límites de tamaño por archivo y tipo MIME `model/gltf-binary` / `model/vnd.usdz+zip` en el plan en uso. El esquema hoy tiene un solo campo `modelo3dId` (`string`); AR necesita **dos archivos** (GLB y USDZ): habría que reemplazarlo por dos campos `v.id("_storage")` (p. ej. un GLB y un USDZ; nombres a definir). Está vacío, así que la migración es trivial (verificar en la base de producción).

**Fallback (nunca bloquea pedir):**

1. Sin AR en el dispositivo: visor 3D integrado.
2. Sin WebGL o falla la carga del modelo: se muestra la foto (`fotoId`).
3. Sin foto ni modelo: tarjeta sin foto, como hoy.
4. Producto con solo GLB (sin USDZ): AR en Android y visor 3D en iOS; el panel lo avisa.

**Panel de carta (`/panel/carta`):**

- Subir, reemplazar y quitar GLB y USDZ por producto, con permiso `products.write`.
- Validación de tipo y tamaño máximo, y vista previa con `<model-viewer>` antes de guardar. Reusar el patrón de `convex/fotos.ts` (URL de subida, validación, no borrar un archivo en uso, borrar el previo al reemplazar).
- Mostrar en la carta del panel qué productos tienen modelo y cuáles solo uno de los dos archivos.
- Auditoría del cambio, como con el precio (a decidir).

**Carta pública (plato):**

- Botón "Verlo en tu mesa" solo si hay modelo. Las queries públicas deberían devolver las URLs de los modelos igual que la de la foto (a verificar en `convex/cartaPublica.ts`).
- Mensaje corto de cómo apuntar la cámara a la mesa.

**Tamaño y dependencias:**

- **Código: M** (campos, subida y vista previa en el panel, visor y fallback en la carta, tests, pruebas en celulares reales). **Producir los modelos es lo que más pesa** y queda fuera del código.
- Depende de: platos capturados y exportados con escala real, y de las pruebas en celulares iOS y Android reales.
- **Riesgo principal:** que capturar buenos modelos de comida cueste más que el código. Empezar con 3–5 platos piloto.

## Ideas nuevas (V2-25 a V2-38)

Ideas propuestas para que la app siempre tenga novedades; el dueño las eligió. Solo lista: sin calendario ni orden de salida. Prioridades y tamaños son sugerencias (la A queda reservada para el lanzamiento).

- **V2-25 Pedir desde la mesa.** El comensal manda su pedido desde el celular y el mozo lo confirma. Se apoya en mesas y sesiones y en promos: debe pasar por `aplicarPromosMesa` como el resto de los pedidos de mesa. Verificado: hoy el comensal **no** puede pedir. Agregar ítems exige el permiso `orders.create` del personal (`convex/orders.ts:62-63` `agregarItems`; `convex/comandas.ts:94-95` `enviar`; ambos llaman a `aplicarPromosMesa`: `convex/orders.ts:72`, `convex/comandas.ts:109`). Lo único público de la mesa es pedir el ingreso (`convex/mesas.ts:212` `solicitar`) y `app/(comensal)` no tiene mutaciones de pedidos. Abierto: ¿va directo a cocina o lo confirma el mozo?, ¿cualquier persona de la sesión puede pedir?
- **V2-26 "Agotado hoy".** Botón por plato para marcarlo agotado, sin unidades (stock liviano; no reemplaza a V2-14). Se apoya en carta del panel y carta pública. Abierto: ¿se reinicia solo al día siguiente?, ¿quién puede marcarlo?
- **V2-27 Cartelera de peñas.** Artistas, horarios y reserva desde el show. Amplía V2-01 (Próximo show) y se apoya en reservas. Abierto: ¿quién carga los shows?, ¿se vincula con las franjas de reserva?
- **V2-28 "A la gorra" digital.** Aporte voluntario para los músicos con Mercado Pago. Depende de la cartelera (V2-27) y de pagos con Mercado Pago. Abierto: ¿a qué cuenta de MP va y cómo se reparte?; registrarlo aparte de la venta y consultar al contador.
- **V2-29 Etiquetas y filtros.** Sin TACC, vegetariano, picante, alérgenos, cargados en la carta del panel y filtrables en la carta pública. Abierto: lista cerrada de etiquetas; responsabilidad del bar sobre los alérgenos.
- **V2-30 "Va bien con…".** Sugerir un vino o postre al pedir, en la carta y en la comanda del mozo. Abierto: ¿sugerencias cargadas a mano por producto o automáticas?
- **V2-31 Opinión de 1 toque.** Al cerrar la mesa, el comensal opina por plato y el dueño recibe aviso. Se apoya en la cuenta en vivo y en avisos. Abierto: ¿es anónima?, ¿solo la ve el dueño?
- **V2-32 Lista de espera.** Aviso push cuando se libera una mesa. Se apoya en reservas y avisos. Abierto: ¿se anota desde un QR en la puerta?, ¿requiere push o teléfono?
- **V2-33 Mapa del salón en vivo.** Mesas por color: libre, pidiendo, esperando, pagando. Se apoya en mesas y sesiones y en llamar al mozo. Abierto: ¿plano dibujado por el dueño o grilla por sector?
- **V2-34 Cumpleaños en la reserva.** Campo en la reserva con aviso al mozo y postre o vela. Se apoya en reservas. Abierto: ¿beneficio fijo?
- **V2-35 Carta de temporada.** Fechas patrias (25 de Mayo, 9 de Julio, Día de la Tradición) con platos típicos (locro, pastelitos). Se apoya en promos y carta del panel. Abierto: ¿qué fechas?, ¿plantillas de carta y promos por fecha?
- **V2-36 "Hoy en vivo".** Para el dueño: ventas, mesas ocupadas y platos que salen. Se solapa con Reportes (V2-15), pero debe quedar liviano y **no depender de caja** (V2-13); se apoya solo en pedidos. Abierto: ¿qué métricas?
- **V2-37 Tarjeta de regalo.** "Invitale una peña". Depende de pagos y de cupones (V2-03), y de la decisión D7. Abierto: vencimiento y aspectos legales.
- **V2-38 "¿Qué hay de nuevo?".** Pantalla de novedades para personal y comensales; no depende de otra feature. Abierto: ¿quién escribe las notas?, ¿se muestra una sola vez por usuario?

## Decisiones abiertas para el dueño

| # | Decisión | Afecta a |
| --- | --- | --- |
| D1 | 3D (AR): ¿quién captura los modelos (el dueño, el bar, un tercero) y con qué equipo? | V2-06 |
| D2 | 3D (AR): ¿qué platos van primero (propuesta: 3–5 de piloto)? ¿Plato real o de utilería? | V2-06 |
| D3 | ¿Qué hacer con mesas abiertas por muchas horas: cierre automático, aviso o nada? | V2-09 |
| D4 | Carta real de La Cautiva para cargar en staging | V2-12 |
| D5 | ¿Se retoman caja, stock, puntos y reportes? ¿En qué orden? | V2-05, V2-13, V2-14, V2-15 |
| D6 | Caja: turnos reales, quién corrige efectivo, reparto de propinas | V2-13 |
| D7 | Puntos y cupones: tasa, premios y vencimiento | V2-03, V2-05 |
| D8 | Stock: qué productos se controlan por unidades | V2-14 |
| D9 | Dónde se cargan los shows y qué se muestra | V2-01 |
| D10 | ¿Recibo por pago parcial? | V2-02 |
| D11 | Dominio propio y traspaso de cuentas al dueño | V2-19, V2-20 |
| D12 | Validación fiscal con el contador; dirección, CUIT y teléfono del bar | V2-18 |
| D13 | Procedimiento ante caídas de internet | V2-21 |
| D14 | Política de cancelación con cargo (por defecto: sin cargo) (`docs/features/pedidos-core.md:61`) | pedidos |
| D15 | Logo en buena calidad | V2-22 |
| D16 | Pedir desde la mesa: ¿va directo a cocina o lo confirma el mozo? ¿Puede pedir cualquiera de la sesión? | V2-25 |
| D17 | Agotado hoy: ¿se reinicia solo al día siguiente? ¿Quién puede marcarlo? | V2-26 |
| D18 | Cartelera: ¿quién carga los shows y se vincula con las franjas de reserva? | V2-27 |
| D19 | A la gorra: ¿a qué cuenta de MP va y cómo se reparte? Consultar al contador | V2-28 |
| D20 | Etiquetas: lista cerrada y responsabilidad del bar sobre los alérgenos | V2-29 |
| D21 | Opinión de 1 toque: ¿anónima? ¿Solo la ve el dueño? | V2-31 |
| D22 | Lista de espera: ¿QR en la puerta? ¿Push o teléfono? | V2-32 |
| D23 | Mapa del salón: ¿plano dibujado por el dueño o grilla por sector? | V2-33 |
| D24 | Cumpleaños y carta de temporada: ¿beneficio fijo? ¿Qué fechas? | V2-34, V2-35 |
| D25 | Hoy en vivo: ¿qué métricas? | V2-36 |
| D26 | Tarjeta de regalo: vencimiento y aspectos legales | V2-37 |
| D27 | Maridaje y novedades: ¿sugerencias a mano o automáticas? ¿Quién escribe las notas? | V2-30, V2-38 |

## Fuera de alcance declarado (no son v2 salvo que el dueño lo pida)

- Envío a domicilio en take-away y viandas (`docs/features/take-away.md:18`, `docs/features/viandas.md:16`; el modelo no debe impedirlo).
- Seña o pago anticipado y venta de entradas en reservas (`docs/features/reservas.md:17`).
- WhatsApp y SMS (`docs/features/avisos.md:19`). El email de invitación (`docs/decisiones/ADR-007-roles-y-acceso.md:39`) quedó descartado: "mail no se va a usar al final" (`odd/tasks/avisos.md` L13).
- Factura electrónica (`docs/features/recibo-pdf.md:15`).
- Checkout Bricks (`docs/features/pagos-mercadopago.md:19`).
- Panel global de varios bares (ADR-008: un bar por repo).
