# comandas-mozo

Etapa: 4 · Riesgo: medio

## 1. Objetivo
Que el mozo cargue los pedidos de cada mesa desde su celular, rápido.

## 2. Alcance
- Pantallas de mozo: Mis mesas, Mesa.
- Buscar producto, elegir variantes, cantidad y nota, enviar a cocina.
- Ver ítems de la mesa con su estado de preparación.
- Marcar entregado; anular ítem pendiente con motivo (si tiene permiso).

## 3. Fuera de alcance
Pedido hecho por el comensal.

## 4. Requisitos funcionales
- RF1. Cargar varios ítems y enviarlos juntos.
- RF2. Ver mesas abiertas con indicador de llamados y de ítems listos.

## 5. Reglas de negocio
- R1. Los ítems se agregan al pedido de la sesión abierta; no hay pedidos de mesa sin sesión.
- R2. El envío es idempotente: tocar dos veces "Enviar" no duplica.
- R3. Anular un ítem ya en preparación avisa a su sector.

## 6. Validaciones
Las de pedidos-core.

## 7. Permisos
`orders.create`; anular con `orders.cancel`.

## 8. Estados y transiciones
Ver pedidos-core.

## 9. Manejo de errores
Sin conexión al enviar: la comanda queda guardada en el celular y sale sola al volver, con la misma clave. Ver `modo-offline.md`.

## 10. Criterios de aceptación
Reglas con test; cargar un pedido de 5 ítems en menos de 30 segundos en un celular.

## 11. Escenarios de prueba
- Doble toque en Enviar → un solo pedido.
- Cargar en mesa sin sesión → rechazado.

## 12. Dependencias
mesas-y-sesiones, pedidos-core, cocina-y-barra.

## 13. Riesgos conocidos
Adopción del personal: probar en el piloto.

## 14. Decisiones pendientes
Resueltas (25/11/2026):
- Cada "Enviar" crea un pedido nuevo ligado a la sesión abierta. El pedido de la mesa es la sesión entera, y la cuenta suma sus pedidos. Así cocina ve cada comanda aparte y la máquina de estados de pedidos-core no cambia.
- El indicador de llamados de RF2 queda para llamar-mozo. Por ahora solo está el de ítems listos.
- El mozo con `orders.cancel` anula ítems en cualquier estado no cobrado, como ya permite pedidos-core. R3 avisa a los preparadores del sector solo si el ítem está en preparación, nunca a quien anula.

## 15. Estado de implementación (25/11/2026)
Ver `odd/tasks/comandas-mozo.md`.
- Backend:
  - `comandas:enviar` exige una sesión abierta (R1) y es idempotente por `claveEnvio` (R2).
  - `comandas:mesa` devuelve los ítems de la sesión con su estado, sin montos.
  - `salon:mesas` suma la cantidad de ítems listos por mesa.
  - `orders:anularItem` avisa al sector (R3).
- Mozo:
  - Mis mesas muestra cuántos ítems listos tiene cada mesa y un link "Pedidos de la mesa".
  - `/mozo/mesa/[id]` tiene dos pestañas:
    - Cargar pedido: buscar, elegir variantes, cantidad y nota, y enviar.
    - Ítems de la mesa: entregar y anular con motivo.
  - La comanda se guarda en el celular. Un envío sin confirmar conserva su clave, así que el reintento no duplica (§9).
- Promos (promos T2): al enviar, `comandas:enviar` aplica las promos activas del momento a cada ítem (`aplicarPromosMesa`) y guarda la foto en el ítem. El mozo ve una línea por promo, "Promo 2x1 −$ 14.000" o "Promo {nombre} −{monto}", en el ticket de la cuenta y en la cuenta por persona. Al cargar, los productos con un 2x1 que se aplicaría ahora muestran "2x1: la 2.ª sale gratis" (consulta `promos:dosPorUnoActivos`, `orders.create`, refrescada cada minuto; ver `docs/features/promos.md` R12 y R13). Un reintento con la misma `claveEnvio` no duplica promos ni usos.
- Promos (promos T2): al enviar, `comandas:enviar` aplica las promos activas del momento a cada ítem (`aplicarPromosMesa`) y guarda la foto en el ítem. El mozo ve "Promo {nombre} −{monto}" en el ticket de la cuenta y en la cuenta por persona. Un reintento con la misma `claveEnvio` no duplica promos ni usos.
- Libre (promo-libre T3, S2-S4): mientras hay una libre activa, la pestaña Cargar pedido ofrece "Cargar la libre" con la cantidad de personas (cantidad = personas, "{nombre} — $ X por persona"); el ítem se asigna a personas como cualquier otro y "Quitar la libre" lo saca de la comanda. Los productos que entran en la libre tienen el interruptor "Va por la libre", apagado de entrada ("Apagado se cobra a precio de carta") y solo visible si la mesa tiene la libre; un renglón marcado siempre se puede desmarcar y la marca nunca se borra sola. Los ítems por la libre llevan la etiqueta "por la libre" en la comanda, en la cuenta, en el ticket y en la cola de cocina; el ítem de cobro de la libre no aparece en la cocina. `comandas:enviar` rechaza con CONFLICT si la mesa no tiene la libre, el producto no entra o la franja terminó. Solo el mozo la carga (el comensal no). Ver `promos.md` R14-R19 y R20.
- Agilidad del mozo (21/12/2026):
  - Mis mesas: "Cargar pedido" en cada mesa ocupada entra directo. Una mesa libre se abre con un toque en la cantidad (1 a 8; "Otra cantidad" para el resto) y pasa sola a cargar el pedido, sin esperar al servidor: la apertura va por la cola de modo-offline. La reserva se elige antes; la referencia, antes o después.
  - Cargar pedido: categorías fijas arriba, "Lo que más cargás" (hasta 8 productos, contados en ese celular al confirmarse cada envío, desde 3 productos), cuántos hay de cada uno en la comanda, opciones en una hoja desde abajo (en computadora, en la columna de la comanda) y "Ver" para revisar antes de enviar.
  - Repetir: "Otra" suma una unidad de un ítem ya pedido y "Repetir la última ronda" suma el último envío, con sus opciones, nota y persona. Nada se envía solo, y lo agotado o fuera de carta se nombra en vez de sumarse. `comandas:mesa` devuelve para esto `productId`, `opciones` y `personaId` (sin nombre ni montos).
  - Listos para entregar dice a qué mesa va cada pedido, o el nombre en take away.
- Ítem comodín: en la pestaña Cuenta, "Agregar ítem comodín" suma a la cuenta algo que no está en la carta (por ejemplo, "Préstamo del asador") con descripción libre (hasta 60 caracteres) e importe. `comandas:agregarComodin` exige `orders.create` y mesa abierta, es idempotente por `claveEnvio` y queda en auditoría (`orderItems.charge`), porque es el único precio que escribe el personal. Crea su propio pedido ya `entregado`: no pasa por cocina, no avisa y no recibe promos. Después se asigna, descuenta, cobra y anula como cualquier ítem. Un reintento con la misma clave y otros datos se rechaza con CONFLICT.
- Novedades: Mis mesas, Mesa, Cocina y el panel muestran una vez por dispositivo, con sesión iniciada, qué cambió (`components/novedades/`). Para volver a avisar, cambiar `VERSION_NOVEDADES` en `bars/la-cautiva/textos-novedades.ts`.
- Pendiente: la prueba del dueño con 5 ítems en menos de 30 segundos en un celular (§10).
- Cuenta con importes (blindaje-qa S8): `comandas:cuenta` exige `orders.create` (mozo, encargado, dueño); cocina (`orders.read` + `orders.prepare`) recibe FORBIDDEN y no ve plata. La vista de la mesa sin importes (`comandas:mesa`) sigue con `orders.read`.
- Mesa cerrada (blindaje-qa M1 M3): anular o entregar ítems de una mesa cerrada se rechaza con CONFLICT "La mesa no está abierta."; el motivo de anulación pasado de 500 caracteres se rechaza con "El motivo no puede superar los 500 caracteres." y los campos de motivo limitan a 500. Entregar un pedido completo desde "Listos" pasa sus ítems `listo` a `entregado`.
- Anular un ítem ofrece los motivos como botones; solo "Otro" pide escribir. Con `products.availability` y conexión, "¿Se terminó algo?" en "Cargar pedido" marca productos agotados por hoy o los vuelve a ofrecer. El mozo no tiene ese permiso por defecto: se prende en Roles.
