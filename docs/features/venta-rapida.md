# venta-rapida

Etapa: 4 · Riesgo: medio

## 1. Objetivo
Llevar la cuenta de lo que se vende en la barra después del servicio de mesas (pasadas las 12:30, aprox.), cuando ya no se usan mesas ni mozos y la gente pide directo en la barra. Es un contador: tocás el producto y se suma con su precio.

## 2. Alcance
- Sección "Venta rápida" en el panel (`/panel/venta-rapida`).
- Turno de venta: se abre con "Abrir" y se cierra con "Cerrar".
- Grilla con los productos de la carta y sus precios, con filtro por categoría.
- Ticket en vivo con −/+ por producto y "Deshacer último".
- Pie con el total vendido y la cantidad de ítems.
- Listado final al cerrar, con Imprimir, CSV y PDF.
- Historial de turnos cerrados, con detalle y las mismas exportaciones (`/panel/venta-rapida/historial`).

## 3. Fuera de alcance
Cobro, medios de pago, mesas, pedidos, descuentos, propinas, stock y arqueo de dinero. No toca la caja ni las cuentas de mesa. Ver "Relación con caja-diaria" en §15.

## 4. Requisitos funcionales
- RF1. Abrir un turno.
- RF2. Tocar un producto lo suma al ticket; −/+ y "Deshacer último" corrigen.
- RF3. Ver en vivo el total y la cantidad de ítems.
- RF4. Cerrar y ver el listado de lo vendido; imprimirlo o descargarlo (CSV, PDF).
- RF5. Consultar el historial de turnos cerrados.
- RF6. Atajos (S12): productos sueltos que solo existen en la venta rápida, con nombre y precio propios, que se suman con un toque como cualquier producto.

## 5. Reglas de negocio
- R1. Un solo turno abierto a la vez: abrir con otro abierto es `CONFLICT`.
- R2. El precio se congela al primer agregado del producto en el turno (nombre, categoría y precio unitario); un cambio posterior de la carta no altera el turno. Si un producto baja a 0 y se vuelve a agregar, se toma de nuevo el precio vigente.
- R3. Un producto agotado igual se puede vender: el contador registra lo que salió de la barra, y un "agotado" viejo no lo bloquea. La grilla lo marca.
- R4. Un producto inactivo, o de una categoría inactiva, no se vende (`NOT_FOUND`).
- R5. Se puede cerrar un turno vacío (así se deja una apertura por error); "Cerrar" está habilitado aunque el ticket no tenga ítems. El listado dice "No se registraron ventas en este turno." y queda en $ 0 y 0 ítems en el historial; Imprimir, CSV y PDF funcionan igual.
- R6. Un turno cerrado no se modifica. Al cerrar se descarta el registro de deshacer.
- R7. "Deshacer último" revierte el último agregado todavía vigente; repetido, retrocede de a uno. −1 de un producto saca también su agregado del registro.
- R8. CSV: separador `;`, BOM UTF-8, importes en pesos con coma decimal (`1500,50`). Las celdas de texto que empiezan con `=`, `+`, `-`, `@`, tabulación o retorno de carro llevan un `'` adelante (anti fórmulas de planilla).
- R9. Atajos: viven en su propia tabla (`ventaRapidaAtajos`), nunca en `products`. Ninguna otra pantalla los lee (carta pública, comandas, take away, viandas, promos, aumento), así que no pueden filtrarse. Se venden como un producto: línea con nombre y precio congelados al primer agregado, categoría "Atajos", mismo registro de deshacer, mismos totales, cierre, historial, CSV y PDF. Un atajo desactivado o inexistente no se vende (`NOT_FOUND`); si se desactiva con el turno abierto, las unidades ya cargadas se pueden restar. Cambiar el precio no altera lo ya cargado en el turno. Eliminar (eliminar-entidades S5/S6) es un borrado lógico (`eliminada`/`eliminadaEn`/`eliminadaPor`, como las promos) y queda en auditoría como `ventaRapidaAtajos.delete`: el atajo sale de la lista de gestión y de la grilla, y editarlo, venderlo o eliminarlo otra vez es `NOT_FOUND`. Las líneas ya cargadas son una copia (nombre y precio congelados): si se elimina con el turno abierto la línea queda, se puede restar con `quitarAtajo` y el turno cierra normal; los turnos cerrados, el historial, el CSV y el PDF siguen mostrando sus líneas.

## 6. Validaciones
Dinero en centavos enteros. Atajos: nombre recortado, no vacío, hasta 100 caracteres; precio entero en centavos mayor a cero (mismo tope que `products`); si no, `INVALID_INPUT` y no se guarda nada. El `turnoId` de `detalle` viene de la URL: inválido, inexistente o todavía abierto es `NOT_FOUND`.

## 7. Permisos
`quickSales.manage`, etiqueta "Usar venta rápida" (Roles). Lo tienen por defecto el dueño (siempre, calculado al leer) y el encargado. En instalaciones existentes hay que agregarlo al rol encargado en la pantalla Roles: los roles ya guardados no lo reciben solos. Cualquier otro rol o miembro lo obtiene como permiso del rol o extra. Los atajos usan el mismo permiso (no hay uno aparte). Entrada "Venta rápida" en la navegación del panel, después de "Carta".

**Atajos, cómo crear "Fernet 2x1"**: en Venta rápida, pestaña "Atajos" (`/panel/venta-rapida/atajos`, con o sin venta abierta) → Nombre "Fernet 2x1", Precio "$ 15.000" → "Crear atajo". En la pestaña "Vender" aparece primero, en el grupo "Atajos" (y en el filtro "Atajos"). Para cambiar el precio o el nombre: tocar el atajo. Para sacarlo de la grilla sin perderlo: tocarlo y "Desactivar" (se puede volver a "Activar"). Para quitarlo del todo: "Eliminar" → "Sí, eliminar" (o "Volver"); desaparece de la lista y las ventas ya hechas se conservan. El precio se escribe en pesos y se guarda en centavos.

## 8. Estados y transiciones
`abierto` → `cerrado`. Flujo en pantalla:
1. Sin turno: botón "Abrir".
2. Con turno: tocar productos, −/+, "Deshacer último".
3. "Cerrar": vista previa → confirmar → listado final con Imprimir / CSV / PDF / Volver.
4. "Historial": turnos cerrados, más nuevo primero ("Cargar más"), con detalle y las mismas exportaciones.

## 9. Manejo de errores
- Sin turno abierto (agregar, quitar, deshacer, cerrar): `INVALID_TRANSITION` "No hay un turno de venta rápida abierto."
- Abrir con otro abierto: `CONFLICT` "Ya hay un turno de venta rápida abierto."
- Producto no vendible: `NOT_FOUND` "Ese producto no está en la carta."
- Quitar un producto que no está en el ticket: `NOT_FOUND` "Ese producto no está en el ticket."
- Nada para deshacer: `INVALID_TRANSITION` "No hay nada para deshacer."
- Los errores de las mutaciones se muestran en línea en la pantalla; si falla la carga del detalle, aparece un error con "Volver".

## 10. Criterios de aceptación
Reglas con test; abrir, vender, corregir, cerrar y ver el historial funcionan con los totales correctos; el listado se imprime y se descarga en CSV y PDF.

## 11. Escenarios de prueba
- Abrir dos veces → el segundo es `CONFLICT`.
- Agregar, quitar y deshacer → total y cantidad de ítems cuadran.
- Cambiar el precio del producto después de agregarlo → el turno conserva el precio original.
- Producto agotado → se vende; inactivo o de categoría inactiva → `NOT_FOUND`.
- Cerrar un turno vacío → permitido.
- Usuario sin el permiso, o con la membresía desactivada → rechazado.
- CSV con celda que empieza con `=` → sale con `'` adelante.

## 12. Dependencias
roles-y-acceso (el permiso y su pantalla), carta-admin (productos y categorías). No usa auditoria (ver §13).

## 13. Riesgos conocidos
- **Tope de arreglos**: `lineas` y `acciones` son arreglos dentro de la fila del turno y Convex limita cada arreglo a 8192 entradas. `acciones` tiene una entrada por unidad agregada, así que un solo turno admite hasta 8192 unidades sin deshacer. Se acepta: un turno de barra de unas horas queda muy por debajo.
- **Sin auditoría, por diseño**: un toque es un contador, no una operación sensible. El turno guarda quién lo abrió y quién lo cerró y cuándo (`abiertoPor`, `cerradoPor`), pero no quién agregó cada unidad. Única excepción: eliminar un atajo escribe `ventaRapidaAtajos.delete`.
- Dos aperturas simultáneas compiten por la lectura del índice: una gana, la otra falla.

## 14. Decisiones pendientes
Resueltas (ver `odd/tasks/venta-rapida.md`, L3): corrección con −1 / Deshacer último; exportación Imprimir + CSV + PDF; el turno empieza con un botón "Abrir"; diseño elegido `design/venta-rapida/03-grilla-y-ticket.html`.

## 15. Estado de implementación
Ver `odd/tasks/venta-rapida.md`. Backend (T2), pantalla (T3) y cierre, exportaciones e historial (T4): hecho en la rama `feature/venta-rapida` (commits `5113167`, `43619fa`, `eb70c86`, `31a24e7`).

- **Relación con caja-diaria**: son independientes. `caja-diaria` (en pausa) controla el dinero del turno con apertura, movimientos y arqueo; venta rápida solo cuenta ítems y precios, no registra medios de pago ni dinero cobrado, y no escribe en la caja. Si caja-diaria se construye, un turno de venta rápida no equivale a una caja abierta.
- **Tabla `ventaRapidaTurnos`**: ver `docs/modelo-datos.md`. Índice `by_estado_abiertoEn`. `total` y `cantidadItems` se actualizan en cada escritura y se congelan al cerrar.
- **API** (`convex/ventaRapida.ts`, todas con `quickSales.manage`; importes en centavos; pasos compartidos en `convex/_lib/ventaRapida.ts`):
  - Atajos (S12): `ventaRapida:atajos` `{}` → todos en orden; `crearAtajo` `{ nombre, precio }` → `{ atajoId }`; `editarAtajo` `{ atajoId, nombre?, precio?, activo? }` → `null`; `eliminarAtajo` `{ atajoId }` → `null` (borrado lógico, audita); `agregarAtajo` / `quitarAtajo` `{ atajoId }` → `null`. Las líneas de atajo traen `atajoId` en lugar de `productId`.
  - `ventaRapida:abrir` `{}` → `{ turnoId }`.
  - `ventaRapida:agregar` `{ productId }` → `null`. Suma una unidad.
  - `ventaRapida:quitar` `{ productId }` → `null`. Resta una unidad; la línea desaparece en 0.
  - `ventaRapida:deshacer` `{}` → `null`.
  - `ventaRapida:cerrar` `{}` → `{ turnoId }`.
  - `ventaRapida:actual` `{}` → turno abierto o `null`: `{ turnoId, abiertoEn, abiertoPor, lineas, total, cantidadItems, puedeDeshacer }`. Cada línea trae `subtotal`.
  - `ventaRapida:carta` `{}` → categorías activas con sus productos activos (las vacías no salen): `{ categoryId, nombre, productos: [{ _id, nombre, precio, fotoUrl, disponible }] }`. `disponible` es el flag de agotado, solo informativo.
  - `ventaRapida:historial` `{ paginationOpts }` → página de turnos cerrados, el más nuevo primero: `{ turnoId, abiertoEn, cerradoEn, total, cantidadItems, abiertoPor, cerradoPor }`.
  - `ventaRapida:detalle` `{ turnoId }` → turno cerrado completo (con `lineas`).
  - De cada persona solo sale `{ _id, nombre }` (o `null` si ya no existe).
- **Pantalla** (`app/panel/venta-rapida/`, `components/venta-rapida/`, `lib/venta-rapida/`): `page.tsx` bajo `RequierePermiso quickSales.manage`; grilla de la carta con filtro por categoría, ticket en vivo, diálogo de cierre (`<dialog>` nativo), listado final e historial (pestañas Vender / Historial). Textos en `bars/la-cautiva/textos-venta-rapida.ts`.
- **Exportaciones**: Imprimir reutiliza la regla `data-imprimible` de `globals.css`; CSV en `lib/venta-rapida/csv.ts`; PDF en `lib/venta-rapida/pdf.ts` (A4, Helvetica, varias páginas, reutiliza `sanitizar` de `lib/recibos/pdf`). Nombre de archivo `venta-rapida-AAAA-MM-DD_HHmm.ext` en la zona horaria del bar.
- **Tests**: `convex/ventaRapida.test.ts` (backend, permisos, miembro desactivado), `lib/venta-rapida/*.test.ts` (resumen, listado, CSV, PDF, vista) y `components/venta-rapida/*.test.tsx` (pantalla, cierre e historial, límite de detalle). Sin e2e: el panel necesita Clerk y Convex en vivo.
- **Pendiente**: prueba del dueño en el navegador y el celular.
