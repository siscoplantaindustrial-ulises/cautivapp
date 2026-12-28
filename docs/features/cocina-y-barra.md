# cocina-y-barra

Etapa: 2 · Riesgo: medio

## 1. Objetivo
Que cada sector de producción vea su cola de trabajo y marque lo que prepara, sin ver montos.

## 2. Alcance
- Pantalla `/cocina` por sector: pedidos con hora, tiempo transcurrido, ítems, cantidades, variantes, notas y destino (mesa, take away, vianda).
- Ruteo automático de ítems por sector según el producto.
- Cambiar estado de ítem: en preparación, listo.
- Aviso sonoro de pedido nuevo y resaltado de demorados.
- Indicador de pedidos listos pendientes de entrega para mozos y mostrador.

## 3. Fuera de alcance
Tiempos estimados por plato. (La comandera impresa se agregó después: §16.)

## 4. Requisitos funcionales
- RF1. Cada sector ve solo sus ítems.
- RF2. Un pedido está listo cuando todos sus ítems no anulados lo están.
- RF3. Anulaciones y cambios se muestran en la cola con marca visible.

## 5. Reglas de negocio
- R1. La cocina nunca ve importes.
- R2. La cocina no puede anular ni borrar: solo cambiar estado de preparación.
- R3. Un pedido pasa a `listo` automáticamente cuando su último ítem queda listo.
- R4. Un ítem se considera demorado al superar el tiempo configurado (por defecto 20 minutos).

## 6. Validaciones
Transiciones de ítem válidas.

## 7. Permisos
`orders.prepare` filtrado por sectores asignados.

## 8. Estados y transiciones
Ítem: `pendiente` → `en_preparacion` → `listo`. Ver pedidos-core.

## 9. Manejo de errores
Sin conexión: banner visible; el sonido no reemplaza la información en pantalla.

## 10. Criterios de aceptación
Reglas con test; probado con dos pantallas (cocina y barra) y un pedido mixto.

## 11. Escenarios de prueba
- Pedido con plato y bebida aparece dividido por sector.
- Último ítem listo → pedido listo.
- La respuesta de la query de cocina no contiene campos de importes.
- Ítem anulado se muestra tachado y no cuenta para "listo".

## 12. Dependencias
pedidos-core.

## 13. Riesgos conocidos
Pantalla de cocina en un dispositivo compartido: sesión de usuario de cocina de larga duración.

## 14. Decisiones pendientes
Sectores reales (por defecto: cocina y barra). Tiempo de demora.

## 15. Implementación
- **Funciones públicas (S2, S6, S7, S10, S14)**: `convex/cocina.ts`, `convex/staff.ts` y `convex/orders.ts`.

  | Función | Permiso | Qué hace |
  | --- | --- | --- |
  | `cocina:cola` {sectorId?} | `orders.prepare` | Devuelve `{ sectores, demoraMinutos, pedidos }`. `sectores` son los que el miembro puede elegir (todos si no tiene asignados). Con `sectorId` ajeno: `FORBIDDEN` "No tenés asignado ese sector.". |
  | `cocina:listosParaEntregar` | `orders.create` | Pedidos en `listo`, del más antiguo al más nuevo, con ítems `{ nombre, cantidad, anulado }`. |
  | `staff:setSectors` {membershipId, sectores} | `users.manage` | Asigna sectores a una membresía (lista vacía = todos). Sin duplicados; sector inexistente: `NOT_FOUND`. Mismas guardas que el resto de `staff` (no sobre uno mismo, no sobre quien tiene más permisos). Auditada como `staff.setSectors`. |
  | `staff:sectores` | `users.manage` | Lista todos los sectores para la pantalla de asignación. |
  | `staff:list` | `users.manage` | Ahora devuelve también `sectores` (vacío si no tiene). |

- **Cola (S2, S7, S9, S10)**: entran los pedidos en `pendiente`, `aceptado` y `en_preparacion` (L3), del más antiguo al más nuevo. Un pedido está en la cola de un sector mientras tenga un ítem vivo de ese sector en `pendiente` o `en_preparacion`; se muestran todos sus ítems de ese sector, anulados incluidos (con `motivoAnulacion`) y con la marca `agregado`. Los pedidos `listo` salen de la cola y pasan al indicador de listos. Cada campo se copia a mano, así que ningún importe sale de la respuesta, quien sea que consulte (R1); las variantes van sin `precioAdicional`.
- **Filtro por sector (S11, S14)**: `memberships.sectores` es opcional; sin asignar (o vacío) ve todos los sectores y elige en pantalla. Con sectores asignados, `orders:prepararItem` rechaza con `FORBIDDEN` "Ese ítem es de otro sector." los ítems que no pertenecen a ninguno de sus sectores. `orders:prepararPedido` rechaza con el mismo error a cualquier miembro con sectores asignados, porque un pedido abarca varios sectores. La cocina sigue sin poder anular ni borrar (`orders.cancel` es otro permiso). La entrega (`orders:atenderPedido`, `entregarItem`) no se filtra por sector.
- **Avance automático del pedido (S8, R3)**: `_lib/pedidos.ts` `estadoPorItems` se ejecuta después de cada transición de ítem (`prepararItem`, `entregarItem`) y después de `orders:anularItem`; no corre en `cancelar`. Solo avanza y solo mientras el pedido está en `pendiente`, `aceptado` o `en_preparacion`: el primer ítem en preparación lleva el pedido a `en_preparacion` (pasando por `aceptado` si estaba `pendiente`, L3) y cuando todos los ítems no anulados están `listo` o `entregado` pasa a `listo`. Los ítems anulados no cuentan; sin ítems vivos no se mueve. `prepararPedido` manual sigue disponible.
- **Ruteo a `barra` (S3, L4)**: `_lib/sectores.ts` `rutearItems` corre al crear y al agregar ítems, sobre el snapshot. Un ítem cuyo producto no tiene sectores se guarda con el sector `barra`, que se crea si falta (`sectorPorDefecto`, constante `SECTOR_POR_DEFECTO`). Los pedidos ya creados no se reescriben.
- **`configuracion.demoraMinutos` (S12, R4)**: campo opcional; `getConfiguracion` (`_lib/configuracion.ts`) devuelve 20 si no existe o no es un entero positivo. `cocina:cola` lo entrega y la pantalla marca como demorado lo que lo supera.
- **`orderItems.agregado` (RF3)**: booleano opcional que pone `orders:agregarItems`; la cola lo devuelve como `agregado` (verdadero/falso) para marcar los cambios posteriores a la creación del pedido.
- **Pantallas**:
  - `/cocina` (`components/cocina/pantalla-cocina.tsx`, lógica pura en `lib/cocina/`): selector de sector (la elección y la del sonido se guardan en `localStorage`; un sector que ya no está disponible vuelve a "todos"), pedidos con hora, tiempo transcurrido (se refresca cada 30 s), canal, ítems con cantidad, variantes y notas, botones de ítem a `en_preparacion` y `listo` (con `orders:prepararItem`), demorados resaltados, anulados tachados con motivo y marca de agregado. Sin botones de anular ni importes. Aviso de pedido nuevo en pantalla; la primera lectura de cada sector (o el cambio de sector) es la línea de base y no avisa. El sonido se sintetiza con Web Audio y se activa con un botón (política de autoplay del navegador); el aviso en pantalla no depende de él (S15). El banner sin conexión es el `ConnectionBanner` existente de `StaffShell`.
  - Ventana de avisos (`components/cocina/ventana-avisos.tsx`, reglas en `lib/cocina/alerta.ts`): botón que abre una ventana siempre visible sobre los demás programas (Document Picture-in-Picture, solo Chrome y Edge de escritorio; en otros el botón no aparece). Sin sonido. Titila una vez por segundo mientras haya ítems sin empezar que nadie marcó «Visto»; si a los 3 minutos siguen sin empezar, vuelve a avisar. Con «reducir movimiento» queda roja fija. Hay que abrirla a mano cada vez que se carga la pantalla y se cierra con la pestaña.
  - Indicador de listos (`components/listos/listos-para-entregar.tsx`): en `/mozo` (antes también en Hoy del panel, que se quitó en panel-contadores), solo se muestra con `orders.create`. Lista los pedidos `listo` y permite marcarlos entregados con `orders:atenderPedido`.
  - `/panel/usuarios` (`components/acceso/usuarios.tsx`, `selector-sectores.tsx`): asignación de sectores por miembro con `staff:setSectors`, usando `staff:sectores`.
  - Los textos están en `bars/types.ts` y `bars/la-cautiva/copy.ts` (`copy.cocina`, `copy.listos`, `copy.usuarios`).
- **§14 resuelta por defecto (S17)**: sectores existentes (`cocina`, `parrilla`, `barra`) y 20 minutos de demora. No hay pantalla de configuración: para cambiar la demora hay que editar `configuracion.demoraMinutos` en la fila existente. Si el bar define otros sectores o otro tiempo, hay que sembrarlos o cambiar ese valor.
- **Verificación manual pendiente**: no se probó en navegador, el sonido, la disposición en tablet ni el criterio de aceptación de §10 (dos pantallas, cocina y barra, con un pedido mixto). Las pantallas no tienen tests de componentes; sí tienen tests las reglas del backend y las funciones puras de `lib/cocina/` y `lib/listos/`.
- **Una tarjeta por mesa**: `/cocina` junta en una sola tarjeta todas las comandas de la misma sesión de mesa (`cocina:cola` devuelve `sessionId`; `agruparPorMesa` en `lib/cocina/cola.ts`). Las comandas van en lista, de la más antigua a la más nueva, cada una con su hora, estado, ítems y botones "Empezar todo" y "Todo listo", que siguen actuando sobre esa comanda. La tarjeta ocupa el lugar de su comanda más antigua. Take away y vianda siguen con una tarjeta por pedido.
- **Blindaje QA (S4, S7)**: la tarjeta de cocina muestra "Mesa N" (`cocina:cola` devuelve `mesa`, el número de la mesa de la sesión; take away y vianda siguen mostrando el nombre del cliente). La cola no incluye pedidos de mesas cerradas (al cerrar se anulan los ítems sin preparar con motivo "mesa cerrada"). Un ítem sin sector o cuyos sectores ya no existen va al sector por defecto (`barra`) y, si tampoco existe, se ve en "Todos". `prepararPedido` a `listo` pasa también sus ítems pendientes o en preparación a `listo`; `atenderPedido` a `entregado` pasa sus ítems `listo` a `entregado`. `listosParaEntregar` no ofrece ítems ya entregados ni pedidos de mesas cerradas. En pantalla, "Todo listo" y "Listo" son un toque y se deshacen durante 8 segundos (`cocina:deshacerListo`: vuelve al estado previo solo lo que se movió, todo o nada, mientras siga `listo`), un `INVALID_TRANSITION` de otro dispositivo que ya movió el ítem se ignora, un fallo de la consulta de la cola muestra un error local con "Reintentar" y los textos largos se parten.

## 16. Comandera impresa

- Las comandas del mozo (y los ítems agregados) se imprimen en una impresora de red mediante un programa en una PC del local (`hardware/puente-impresora/README.md`).
- Se configura en Panel → Salón → Impresora de cocina (`settings.manage`); por defecto, todos los sectores menos barra. Un plato sin sector cuenta como barra.
- Anular un ítem ya enviado a la impresora y no entregado imprime un ticket ANULADO.
- `/cocina` avisa si la impresora no está imprimiendo y permite reimprimir (`orders.prepare`).
- El programa se enciende y apaga con accesos directos en la PC y se cierra solo a las 04:00. Apagado, lo encolado espera.
- Sin impresora activa no se encola nada. Take away y viandas no se imprimen.
- **"Se terminó"** (`products.availability`): desde el plato en `/cocina` marca el producto agotado hasta el cierre del día (`disponibilidad:marcarAgotado`), con "Deshacer". `cocina:cola` devuelve `productId` y `agotado`.
