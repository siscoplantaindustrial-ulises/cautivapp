# Solución de problemas

Manual para cuando algo sale mal en La Cautiva. Cada entrada tiene tres partes fijas: **Problema** (lo que ve la persona, con el mensaje exacto de la pantalla), **Causa** y **Solución** (pasos numerados). Cada una dice también **quién lo resuelve**, para que el mozo encuentre su parte sin leer la de sistemas.

## Cómo usar este manual

1. Buscá en el índice el área donde pasó (comensal, mozo, cocina, panel…) y el síntoma.
2. Si la pantalla muestra un mensaje, buscalo tal cual en la entrada: están copiados de la app.
3. Seguí los pasos en orden. Si el paso dice "avisá a…", paraste de ser tu parte.
4. Si nada alcanza, escalá a quien mantiene la app con: **hora**, **mesa o número de pedido**, **qué tocaste** y **el texto exacto del mensaje** (mejor con captura). Nunca mandes claves, tokens ni el contenido de `.env`.
5. Para saber qué se hizo antes del problema, el dueño mira **Panel → Auditoría** (quién, qué y cuándo; no se puede editar ni borrar).
6. Si lo que necesitás es saber cómo se hace algo (no por qué falló), mirá la [Guía de uso](guia-de-uso.md).

**Quién lo resuelve**

| Etiqueta | Quién es |
| --- | --- |
| 🧑‍🍳 **Personal del bar** | Mozo, cocina, barra: se arregla desde su pantalla |
| 👤 **Dueño desde el panel** | Quien tiene los permisos de gestión en `/panel` |
| 🛠️ **Quien mantiene la app** | Quien accede a Netlify, Convex, Clerk y Mercado Pago (variables, deploys) |

### Mensajes genéricos (cuando la app no da un detalle)

Si un error no trae un texto propio, la app muestra uno de estos según el tipo de error:

| Mensaje | Qué significa | Qué hacer |
| --- | --- | --- |
| "Tenés que ingresar para hacer esto." | No hay sesión | Ingresar (ver [AC-1](#ac-1)) |
| "No tenés permiso para esto" | El rol no incluye esa acción | Avisar al dueño ([AC-3](#ac-3)) |
| "No encontramos lo que buscás. Puede que ya no exista." | Lo borraron o el enlace está mal | Volver a la lista y elegir de nuevo |
| "Eso ya existe." | Duplicado (p. ej. invitar a un email ya cargado) | Buscar el existente |
| "Revisá los datos: algo no está bien." | Un dato no pasa la validación y la app no tiene un texto más preciso | Revisar los campos (formatos, largos) |
| "Ese cambio no se puede hacer en este estado." | Otro dispositivo ya lo cambió o el estado no lo permite | Esperar a que la pantalla se actualice y mirar el estado actual |
| "Algo salió mal de nuestro lado. Probá de nuevo." | Error interno | Reintentar; si repite, escalar ([DV-8](#dv-8)) |
| "No se pudo completar. Probá de nuevo." | Error no clasificado | Reintentar; si repite, escalar |
| "Se nos quemó el locro" / "Algo salió mal de nuestro lado. Probá de nuevo en un ratito." | Pantalla entera rota | Tocar "Probar de nuevo"; si repite, escalar ([DV-8](#dv-8)) |
| "Esta página no está en la carta" / "Puede que el enlace esté viejo o mal escrito." | URL inexistente | Tocar "Volver al inicio" |

## Índice

**Comensal** — [QR y mesa](#comensal-qr-y-mesa) · [Carta](#comensal-carta) · [Llamar al mozo](#comensal-llamar-al-mozo) · [Pagar en la mesa](#comensal-pagar-en-la-mesa) · [Reservas](#comensal-reservas) · [Take-away](#comensal-take-away) · [Viandas](#comensal-viandas) · [Perfil y textos](#comensal-perfil-y-textos)

**Mozo** — [Mesas y comandas](#mozo-mesas-y-comandas) · [Cuenta, descuentos y cobros](#mozo-cuenta-descuentos-y-cobros) · [Llamados y listos](#mozo-llamados-y-listos)

**Cocina y barra** — [Cola de trabajo](#cocina-y-barra)

**Panel (dueño)** — [Carta](#panel-carta) · [Salón y QR](#panel-salon-y-qr) · [Take-away](#panel-take-away) · [Reservas](#panel-reservas) · [Viandas](#panel-viandas) · [Promos y descuentos](#panel-promos-y-descuentos) · [Pagos](#panel-pagos) · [Usuarios y roles](#panel-usuarios-y-roles) · [Auditoría](#panel-auditoria)

**Acceso y sesión** — [Clerk](#acceso-y-sesion)

**Conexión** — [Sin conexión, app instalada y avisos push](#conexion)

**Mercado Pago** — [Pagos y webhook](#mercado-pago)

**Quien mantiene la app** — [Variables, deploys, Convex, CI](#quien-mantiene-la-app)

**Problemas conocidos abiertos** — [AB-1 a AB-5](#problemas-conocidos-abiertos) (B2 a B6)

---

<a id="comensal-qr-y-mesa"></a>
## Comensal · QR y mesa

El comensal escanea el QR de su mesa y **pide ingreso**; el mozo lo habilita desde Mis mesas. No hay código que escribir.

<a id="co-1"></a>
### CO-1 · Mesa no encontrada
*Quién lo resuelve:* 🧑‍🍳 personal del bar / 👤 dueño desde el panel
- **Problema:** el celular muestra "Mesa no encontrada" y "Revisá que el QR esté completo o mirá la carta."
- **Causa:** el enlace del QR está incompleto o cortado, la mesa no existe, o la mesa está **inactiva** en el Salón. También pasa con un QR impreso de otro entorno (desarrollo o staging): cada deployment tiene sus propios identificadores de mesa.
- **Solución:**
  1. Escanear de nuevo, con el QR entero dentro del cuadro de la cámara.
  2. Si sigue igual, el dueño entra a **Panel → Salón** y verifica que la mesa exista y no figure "Inactiva" (botón "Activar").
  3. Reimprimir con **Panel → Salón → "Hoja de QR" → "Imprimir hoja de QR"** (una tarjeta por mesa activa) desde el entorno de producción.
  4. Mientras tanto el comensal puede tocar "Ver la carta".

<a id="co-2"></a>
### CO-2 · El QR muestra la carta en vez de la mesa (mesa cerrada / sin abrir)
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** el comensal escanea y ve solo la carta, sin botón de pedir ingreso. O toca "Pedir ingreso a la mesa N" y ve "La mesa no está abierta."
- **Causa:** la mesa no tiene una sesión abierta (nadie la abrió todavía, o el mozo la cerró). Con mesa cerrada la app muestra la carta de consulta.
- **Solución:**
  1. El mozo abre la mesa en **Mis mesas** (cantidad de comensales de 1 a 50, botón "Abrir mesa").
  2. El comensal escanea de nuevo.

<a id="co-3"></a>
### CO-3 · "Esperando que el mozo te habilite"
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** el comensal ve "Esperando que el mozo te habilite" y "Avisale al mozo que estás en la mesa N".
- **Causa:** su pedido de ingreso está pendiente. El mozo recibe un aviso ("Quieren entrar a la mesa") y lo ve en la tarjeta de la mesa como "1 quiere entrar". Un pedido sin respuesta **vence a los 10 minutos**.
- **Solución:**
  1. El mozo abre la mesa en Mis mesas → **Pedidos de ingreso** → **Aceptar** (o **Rechazar**).
  2. Si el comensal ya vio "El pedido venció", que toque otra vez "Pedir ingreso a la mesa N" (el nuevo pedido reemplaza al anterior).
  3. Si el mozo no ve el pedido, revisar el banner "Sin conexión" ([CX-1](#cx-1)).

<a id="co-4"></a>
### CO-4 · Rechazado, vencido o "Tu acceso a la mesa terminó"
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** aparece "El mozo no habilitó el ingreso", "El pedido venció" o "Tu acceso a la mesa terminó, escaneá el QR de nuevo".
- **Causa:** el mozo rechazó el pedido, pasaron 10 minutos, o el acceso se revocó (el mozo lo revocó o cerró la mesa; cerrar revoca todos los accesos). Un celular guarda **un solo acceso**: escanear otra mesa reemplaza al anterior.
- **Solución:**
  1. Escanear el QR de nuevo y pedir ingreso.
  2. El mozo acepta en Mis mesas. Para sacar a un dispositivo: botón "Revocar" en la lista **Dispositivos**.
  3. Si al revocar sale "Ese acceso ya no está activo.", ya estaba terminado: no hay nada más que hacer.

<a id="co-5"></a>
### CO-5 · "Hay muchos pedidos de ingreso; llamá al mozo."
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** al pedir ingreso aparece "Hay muchos pedidos de ingreso; llamá al mozo." (o "No pudimos pedir el ingreso. Probá de nuevo.").
- **Causa:** la mesa ya tiene 10 pedidos pendientes de otros dispositivos. Es un tope contra abuso. El segundo mensaje es un fallo de red.
- **Solución:**
  1. El mozo atiende la lista **Pedidos de ingreso**: Aceptar a quienes están en la mesa, Rechazar al resto.
  2. El comensal reintenta.

<a id="comensal-carta"></a>
## Comensal · Carta

<a id="co-6"></a>
### CO-6 · "La carta está en la imprenta"
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** la carta muestra "La carta está en la imprenta" y "En cuanto esté lista, vas a encontrar acá cada plato con su precio."
- **Causa:** no hay categorías ni platos activos para mostrar (carta sin cargar, o todo desactivado).
- **Solución:**
  1. **Panel → Carta**: crear la primera categoría y sus platos.
  2. Verificar que categoría y plato no figuren "Inactiva"/"Inactivo" (botón "Activar").

<a id="co-7"></a>
### CO-7 · Carta con "Sin conexión" o precios viejos
*Quién lo resuelve:* 🧑‍🍳 personal del bar (decirle al comensal)
- **Problema:** "Sin conexión" con "No pudimos traer la carta. Revisá tu conexión y probá de nuevo." (botón "Reintentar"), o un cartel "Sin conexión: los precios pueden no estar al día."
- **Causa:** el celular perdió internet. La carta del comensal necesita internet: muestra lo último que bajó.
- **Solución:**
  1. Revisar wifi o datos y tocar "Reintentar".
  2. Si hay duda con un precio, confirmar con el mozo: el precio que vale es el del servidor, no el de la pantalla.
  3. Si **todos** los celulares fallan con el wifi bien, es de sistemas ([DV-8](#dv-8)).

<a id="co-8"></a>
### CO-8 · Plato "Agotado" o "Este plato no está en la carta"
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** un plato figura "Agotado" ("Hoy no hay. Volvé a mirar más tarde."), o al abrirlo dice "Este plato no está en la carta" / "Puede que lo hayan sacado. Fijate en la carta lo que hay hoy."
- **Causa:** el plato se marcó agotado ([PA-9](#pa-9)), se desactivó o se borró (el enlace quedó viejo).
- **Solución:**
  1. Si debería estar: **Panel → Carta → plato → Disponibilidad → "Disponible"**.
  2. Si debería verse y no está: verificar que el plato y su categoría estén activos.
  3. El comensal vuelve a "Volver a la carta".

<a id="co-9"></a>
### CO-9 · "Quiero pedir desde el celular de la mesa"
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** el comensal busca cómo pedir desde su celular en la mesa y no hay cómo. La pestaña de pedir dice "Todavía no se toman pedidos" / "Muy pronto vas a poder pedir desde acá. ¡Marche!".
- **Causa:** no es una falla. En el código actual el pedido de mesa lo carga **el mozo** (comanda); las funciones de pedidos exigen personal con sesión. Desde el celular el comensal ve la carta y su cuenta, llama al mozo y paga. (`docs/producto.md` habla de "pedido del comensal"; no está construido.)
- **Solución:**
  1. El comensal le dice el pedido al mozo, o toca **Llamar al mozo** ([CO-10](#co-10)).
  2. El mozo lo carga en la pestaña "Cargar pedido" ([MZ-6](#mz-6)).
  3. Para pedir para llevar existe **Take away** ([CO-26](#co-26)).

<a id="comensal-llamar-al-mozo"></a>
## Comensal · Llamar al mozo

<a id="co-10"></a>
### CO-10 · El llamado no sale o dice "Ya llamaste hace poco"
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** al llamar aparece "Ya llamaste hace poco. Esperá unos segundos antes de volver a llamar.", "Ya avisamos al mozo por esto. Mirá el estado acá abajo.", "No pudimos avisar al mozo. Probá de nuevo." o un error en "Otro".
- **Causa:** hay un límite de **1 llamado cada 30 segundos por dispositivo**; solo puede haber un llamado activo por mesa y motivo; el texto de "Otro" es obligatorio y de hasta 80 caracteres ("El texto de "Otro" es obligatorio y tiene hasta 80 caracteres; los demás motivos no llevan texto."); sin acceso válido a la mesa el llamado falla.
- **Solución:**
  1. Esperar 30 segundos y reintentar, o mirar el estado ("Avisamos al mozo" → "El mozo va para tu mesa").
  2. En "Otro", escribir 1 a 80 caracteres.
  3. Si el acceso a la mesa terminó, ver [CO-4](#co-4).
  4. El mozo no se enteró: ver [MZ-18](#mz-18).

<a id="comensal-pagar-en-la-mesa"></a>
## Comensal · Pagar en la mesa

El comensal elige cómo pagar (todo, partes iguales, un monto, lo de una persona, ítems y fracciones), una propina opcional y el medio: Mercado Pago, efectivo o tarjeta (con efectivo o tarjeta "avisamos al mozo: viene a la mesa a cobrarte").

<a id="co-11"></a>
### CO-11 · "Todavía no hay nada para pagar en la mesa."
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "Todavía no hay nada para pagar en la mesa." o "La mesa está pagada. ¡Gracias! El mozo la cierra cuando se vayan." (en el servidor: "La mesa no tiene saldo disponible para pagar.").
- **Causa:** la cuenta está en cero (todavía no se cargó nada, o ya se pagó todo).
- **Solución:**
  1. Confirmar con el mozo que los pedidos estén cargados en la mesa ([MZ-6](#mz-6)).
  2. Si ya está pagada, el mozo la cierra ([MZ-2](#mz-2)).

<a id="co-12"></a>
### CO-12 · "Hay un pago en curso…" / ya tiene un pedido de pago o un pago pendiente
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "Hay un pago en curso por todo lo que falta. Esperá a que se resuelva o probá en un ratito.", "Ya tenés un pedido de pago esperando al mozo. Cancelalo para pagar con Mercado Pago.", "Ya tenés un pago con Mercado Pago pendiente. Cancelalo para pedir otro." o "Tenés un pago pendiente con Mercado Pago".
- **Causa:** el monto está **reservado** por otro pago (de ese comensal o de otro) hasta que se apruebe, se cancele o venza. Un pago de mesa vence a los 15 minutos.
- **Solución:**
  1. Seguir con el pago pendiente ("Seguir con el pago") o cancelarlo ("Cancelar pago" / "Cancelar").
  2. Solo cancela quien lo inició; si no es él: "Solo quien inició el pago puede cancelarlo: avisale al mozo." → el mozo cancela desde su pantalla ([MZ-16](#mz-16)).
  3. Para pagar otro monto, cancelar y empezar de nuevo.

<a id="co-13"></a>
### CO-13 · "El saldo cambió mientras elegías"
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "El saldo cambió mientras elegías: ahora el monto es $X. Confirmalo para pagar."
- **Causa:** mientras el comensal elegía, alguien pagó o se cargó algo. El servidor recalcula siempre el monto.
- **Solución:** 1. Leer el monto nuevo. 2. Tocar "Confirmar y pagar" otra vez. No se cobró nada antes de confirmar.

<a id="co-14"></a>
### CO-14 · Monto, propina, partes o ítems inválidos
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** el botón no deja pagar o aparece: "Tiene que ser mayor a cero y no superar lo que falta.", "Escribí un importe válido, por ejemplo 5000 o 5.000,50.", "Escribí una propina válida, por ejemplo 500.", "La propina no puede superar el 100 % del monto.", "No se pudo calcular el monto".
- **Causa:** el monto debe ser mayor a cero y no superar el saldo; la propina va aparte (no baja la cuenta) y llega hasta el 100 % del monto.
- **Solución:** 1. Corregir el campo con el formato del ejemplo. 2. Si el monto no se calcula, tocar "Cerrar" y reabrir Pagar. 3. Si pasa siempre, escalar.

<a id="co-15"></a>
### CO-15 · Partes iguales: "no se puede cambiar" / "todas las partes"
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "Ya se empezó a pagar por partes: la división no se puede cambiar.", "Ya se pagaron, o están en curso, todas las partes.", "La mesa tiene N comensales: se puede dividir en N como máximo.", "La mesa tiene 1 comensal: no se puede dividir." o "Elegí entre 2 y N personas."
- **Causa:** la división queda fija una vez que alguien paga una parte; nunca puede haber más partes que **comensales** de la mesa (la cantidad la fija el mozo).
- **Solución:**
  1. Si faltan comensales en el sistema, el mozo sube la cantidad: en la mesa, **Cambiar** (comensales) → "Uno más" → Guardar ([MZ-4](#mz-4)).
  2. Si la división ya está fija, pagar "Pagás una parte" hasta completarla, o pagar "Un monto" / "Todo lo que falta".

<a id="co-16"></a>
### CO-16 · Por ítems o "lo de una persona": ítems tomados
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "Alguien ya eligió o pagó: … Lo sacamos de lo que elegiste; revisá el monto.", ítem con "Ya está pagado o lo está pagando alguien", "La mesa tiene menos saldo que lo que elegiste: pagás $X, que es lo que falta…", "Nadie tiene nada pendiente de pago." o "{nombre} ya no tiene nada pendiente de pago. Elegí de nuevo."
- **Causa:** otra persona pagó o está pagando esos ítems; un ítem bonificado no se paga; un ítem puede dividirse solo en 1/2 hasta 1/10.
- **Solución:** 1. Elegir otros ítems o otra persona. 2. Revisar el monto antes de confirmar. 3. Si el saldo es menor que lo elegido, se cobra lo que falta y solo se marcan pagados los ítems que entran enteros.

<a id="co-17"></a>
### CO-17 · Nombres de la mesa ("Soy …", "¿De quién es?")
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "Escribí un nombre de hasta 30 caracteres.", "El nombre no puede estar vacío.", "Ya hay alguien con ese nombre en la mesa.", "Ya hay tantos nombres como comensales (N): pedí que se suba la cantidad de comensales de la mesa.", "La mesa ya tiene el máximo de 30 personas.", "Ya tiene un pago: no se puede cambiar de quién es."
- **Causa:** nombres únicos, hasta 30 caracteres (se cuentan los caracteres visibles, emojis incluidos), no más nombres que comensales; un ítem ya pagado o con pago en curso queda bloqueado.
- **Solución:** 1. Usar otro nombre o apellido. 2. Pedir al mozo que suba los comensales. 3. Para un ítem ya pagado, no se reasigna: el mozo ajusta la cuenta con descuento o devolución si corresponde.

<a id="co-18"></a>
### CO-18 · Con efectivo o tarjeta: "El mozo ya viene a cobrarte"
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** el comensal ve "El mozo ya viene a cobrarte" y "Queda esperando hasta que el mozo confirme el cobro o lo canceles vos." y nadie viene.
- **Causa:** el pedido de pago **no vence por tiempo**: espera hasta que el mozo toque "Cobrado" o alguien lo cancele. El monto queda reservado.
- **Solución:**
  1. El mozo ve **"Quieren pagar"** en la cuenta de la mesa: cobra y toca "Cobrado" ([MZ-15](#mz-15)).
  2. Si se arrepienten: "Cancelar" (comensal o mozo). Dice "El pedido de pago se canceló. No se cobró nada: podés elegir de nuevo."
  3. Si el mozo no lo ve, revisar conexión ([CX-1](#cx-1)).

<a id="co-19"></a>
### CO-19 · Mercado Pago desde la mesa: no responde, no se aprobó, procesando
*Quién lo resuelve:* 🧑‍🍳 personal del bar → 🛠️ quien mantiene la app
- **Problema:** "Mercado Pago no responde en este momento. Probá de nuevo en un rato.", "El pago online no está disponible por ahora. Pedile al mozo para pagar en la mesa.", "El pago no se aprobó. No se cobró nada: podés intentar de nuevo.", "Estamos esperando la confirmación de Mercado Pago…", "Mercado Pago está procesando tu pago. Esperá la confirmación: por ahora no se puede cancelar." o "El tiempo para pagar terminó. Cancelá el pago para liberar el monto y empezá de nuevo."
- **Causa:** ver [MP-1](#mp-1) a [MP-5](#mp-5): Mercado Pago caído, rechazo del medio de pago, falta de configuración (`MP_ACCESS_TOKEN`/`SITE_URL`), pago en proceso (no se cancela), o 15 minutos vencidos.
- **Solución:**
  1. Ofrecer pagar con **efectivo o tarjeta** (el mozo cobra): no depende de Mercado Pago.
  2. Si el pago no se aprobó, "Intentar de nuevo" (con otra tarjeta si es rechazo).
  3. Si dice "procesando", esperar; no pagar dos veces. Si Mercado Pago ya cobró: "Mercado Pago ya cobró este pago: no se puede cancelar. Se aplica a la mesa."
  4. Si dice "No pudimos cancelar el pago en Mercado Pago. Probá de nuevo en unos minutos.", reintentar luego.
  5. Si el pago online no está disponible nunca: [MP-4](#mp-4).

<a id="comensal-reservas"></a>
## Comensal · Reservas

Se reserva sin cuenta, con nombre y teléfono, en `/reservar`. Ventana horaria única (por defecto 20:00 a 22:00), 1 a 40 personas.

<a id="co-20"></a>
### CO-20 · "Sin cupo" / "Sin lugar para N esa noche"
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** "Sin lugar para N esa noche"; al reservar, "Sin cupo": "No hay lugar esa noche para esa cantidad de personas." y noches cercanas ("Estas noches cercanas tienen lugar:"), o "Tampoco encontramos noches cercanas con lugar. Probá con otra fecha."
- **Causa:** el cupo es por noche, **en mesas**: una reserva ocupa una mesa cada tantas personas (redondeando para arriba). Un grupo que necesita más mesas que las libres no entra.
- **Solución:**
  1. El comensal elige una noche sugerida ("Elegir") o prueba con menos personas.
  2. El dueño puede subir el cupo en **Panel → Reservas → Configuración** ("Mesas para reservas").

<a id="co-21"></a>
### CO-21 · Fecha u hora que no se puede reservar
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "Para esa fecha no se puede reservar. Probá con otra.", "Solo se puede reservar entre 20:00 y 22:00, ni antes ni después.", "Ese horario ya pasó. Elegí otro.", "Elegí una fecha desde hoy hasta dentro de N días.", "Elegí una hora válida (HH:MM)." o "Las reservas son para 1 a 40 personas."
- **Causa:** se puede reservar a cualquier minuto entre "desde" y "hasta" (los dos incluidos), desde hoy hasta la ventana configurada (por defecto 30 días); una hora de hoy que ya pasó no sirve.
- **Solución:** 1. Elegir una hora dentro del rango que muestra el formulario ("Entre … y …, los dos incluidos"). 2. Fuera de ese horario la app no deja reservar (tampoco la reserva telefónica). Si el bar quiere otro horario, el dueño lo cambia en **Panel → Reservas → Configuración** (no se puede achicar dejando reservas afuera: [PA-16](#pa-16)).

<a id="co-22"></a>
### CO-22 · Reserva duplicada o límite por teléfono
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "Ya tenés una reserva igual (misma fecha, hora y cantidad de personas) con este teléfono. Revisá el enlace que te llegó." o "Ya tenés N reservas activas con este teléfono. Cancelá una o esperá a que pase para reservar otra."
- **Causa:** la app rechaza la repetición exacta y limita las reservas activas por teléfono (es un ajuste del bar, de 1 a 20). No devuelve el enlace existente a propósito: lo vería cualquiera que conozca el teléfono.
- **Solución:** 1. Buscar el enlace guardado ([CO-24](#co-24)). 2. Cancelar una reserva con el enlace, o pedirle al bar que la cancele (Panel → Reservas → Agenda → "⋯" → "Cancelar reserva"). 3. El dueño puede subir "Reservas activas por teléfono" en los ajustes.

<a id="co-23"></a>
### CO-23 · Nombre o teléfono inválidos
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "Ingresá un nombre de 2 a 60 caracteres." o "Ingresá un teléfono argentino válido, con código de área."
- **Causa:** el teléfono se normaliza a +54 más 10 dígitos (acepta "+54 9", el 0 del área y el 15 del celular); sin código de área no pasa.
- **Solución:** 1. Escribir el teléfono con código de área (ej. 11 5555-1234). 2. Nombre de 2 a 60 caracteres.

<a id="co-24"></a>
### CO-24 · "Reserva no encontrada" (enlace roto o perdido)
*Quién lo resuelve:* 🧑‍🍳 personal del bar / 👤 dueño desde el panel
- **Problema:** "Reserva no encontrada" / "Revisá que el enlace esté completo."
- **Causa:** el enlace de la reserva (`/reserva/<token>`) está cortado o es de otro entorno. La app no distingue "mal formado" de "inexistente". Sin enlace el comensal no puede ver ni cancelar: "Sin el enlace, para cambiarla tenés que llamar al bar."
- **Solución:**
  1. Abrir el enlace completo desde el mensaje o la nota donde lo guardó.
  2. Sin enlace: el comensal llama al bar; el dueño busca la reserva en **Panel → Reservas → Agenda** (día, nombre, teléfono) y la gestiona ("Llegó" o "⋯" → "Cancelar reserva").
  3. Reserva nueva: "Reservar una mesa". Si la anterior sigue activa, cancelarla desde la Agenda para no ocupar cupo.

<a id="co-25"></a>
### CO-25 · No se puede cancelar la reserva
*Quién lo resuelve:* 🧑‍🍳 personal del bar / 👤 dueño desde el panel
- **Problema:** "La hora de la reserva ya llegó: para cancelarla, comunicate con el bar.", "Ya no se puede cancelar desde acá. Si necesitás cambiar algo, comunicate con el bar." o "Esta reserva ya no se puede cancelar."
- **Causa:** desde el enlace solo se cancela antes de la hora y mientras la reserva esté vigente.
- **Solución:** 1. El comensal llama al bar. 2. El dueño la cancela o la marca desde **Agenda**: "Llegó" o, en "⋯", "No se presentó" (solo después de la hora) y "Cancelar reserva".

<a id="co-25b"></a>
### CO-25b · El aviso de la reserva no llega
*Quién lo resuelve:* 🧑‍🍳 personal del bar → 🛠️ quien mantiene la app
- **Problema:** el comensal no recibió el recordatorio "Hoy tenés tu reserva".
- **Causa:** el recordatorio sale a las **12:00 del día de la reserva**, solo a **ese dispositivo**, solo si la reserva sigue confirmada y el comensal tocó "Avisarme" y aceptó el permiso en `/reserva/<token>`. No se manda "Reserva confirmada" a propósito. Otras causas: notificaciones bloqueadas, navegador sin soporte, avisos sin configurar.
- **Solución:** 1. Abrir el enlace de la reserva y tocar "Avisarme" ("Listo: te vamos a avisar el día de tu reserva."). 2. Si dice "Las notificaciones están bloqueadas en este navegador…", habilitarlas en los ajustes del sitio. 3. Para el resto ver [CX-3](#cx-3) y [CX-4](#cx-4).

<a id="comensal-take-away"></a>
## Comensal · Take-away

Se pide en `/take-away` (la carta del QR es solo de consulta). El carrito y la lista "Tus pedidos" viven **en ese navegador**.

<a id="co-26"></a>
### CO-26 · Take-away cerrado o en pausa
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** "Take away cerrado por ahora. Volvé a intentar en el horario de atención." o "Take away en pausa por el momento. Probá de nuevo en un rato." (en el servidor: "El take away está cerrado en este horario." / "El take away está pausado. Probá en un rato.")
- **Causa:** estamos fuera de las franjas de horario, no hay horario cargado (sin horario el take-away está **cerrado**), o el dueño lo pausó.
- **Solución:**
  1. **Panel → Take away**: si dice "Take away pausado: no se reciben pedidos.", tocar **"Reanudar"**.
  2. Si es horario: **Configuración** del take-away → cargar las franjas (día y horas HH:MM, hasta 50 franjas) ([PA-12](#pa-12)).
  3. El comensal vuelve a intentar dentro del horario.

<a id="co-27"></a>
### CO-27 · "Lo antes posible" cerca del cierre
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** "Con la demora de preparación el pedido saldría después del cierre. Probá mañana o elegí otro horario." o "Elegí una franja de retiro válida."
- **Causa:** "Lo antes posible" = ahora + tiempo de preparación (por defecto 20 minutos). Si eso cae fuera del horario o después del cierre del día, se rechaza. Las franjas de retiro se ofrecen cada 15 minutos, desde ahora + anticipación mínima hasta el cierre.
- **Solución:** 1. El comensal elige una franja anterior al cierre o pide otro día. 2. Si el tiempo de preparación se queda corto para el bar, el dueño lo ajusta en la configuración (minutos de preparación y de anticipación, de 1 a 240) ([PA-12](#pa-12)).

<a id="co-28"></a>
### CO-28 · Límite de pedidos sin pagar por teléfono
*Quién lo resuelve:* 🧑‍🍳 personal del bar / 👤 dueño desde el panel
- **Problema:** "Ya hay 2 pedidos sin pagar abiertos con este teléfono. Retiralos o esperá a que se cierren para pedir otro."
- **Causa:** tope contra pedidos falsos: 2 pedidos abiertos sin pagar por teléfono (cuentan los que se pagan al retirar o esperan el pago online; no los pagados online). Todas las formas de escribir el mismo número cuentan juntas.
- **Solución:**
  1. El comensal retira o cancela sus pedidos abiertos (desde su seguimiento, mientras estén "Recibido").
  2. Si es un pedido que nunca se va a retirar, el dueño lo rechaza con motivo en **Panel → Take away** (el cron lo marca "Para revisar" al cierre del día: [PA-14](#pa-14)).

<a id="co-29"></a>
### CO-29 · Carrito: agotado, vacío, cantidades, notas
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "“{plato}” está agotado. Quitalo para poder confirmar.", "El pedido tiene que tener al menos un ítem.", "La cantidad tiene que ser un número entero de 1 a 99.", "El pedido puede tener hasta 50 ítems. Dividilo en dos pedidos.", "Las notas tienen hasta 140 caracteres." o "Faltan elegir variantes de "{plato}"."
- **Causa:** el servidor valida el carrito contra la carta **en el momento de confirmar** (puede haber cambiado desde que lo armó).
- **Solución:** 1. Quitar el plato agotado o elegir sus opciones obligatorias. 2. Acortar la nota (140 caracteres visibles, emojis incluidos). 3. El carrito está en el navegador: otro celular o modo privado empiezan vacíos ([AC-6](#ac-6)).

<a id="co-30"></a>
### CO-30 · Seguimiento: "Pedido no encontrado", demorado, cancelar
*Quién lo resuelve:* 🧑‍🍳 personal del bar / 👤 dueño desde el panel
- **Problema:** "Pedido no encontrado" ("Revisá que el enlace esté completo."), "Tu pedido viene demorado. Gracias por la paciencia.", "El bar ya aceptó tu pedido. Para cancelarlo, comunicate con el bar." o "Este pedido ya está cancelado."
- **Causa:** el enlace (`/take-away/pedido/<token>`) está incompleto; el retiro prometido ya pasó y el pedido no está listo; el cliente solo puede cancelar mientras el pedido está "Recibido" (pendiente). El seguimiento no manda push: se actualiza en vivo con la página abierta.
- **Solución:** 1. Abrir el enlace completo o la lista **"Tus pedidos"** de ese mismo navegador. 2. Para cancelar un pedido aceptado, el comensal llama; el dueño lo rechaza con motivo en el panel. 3. Pedido demorado: cocina lo prioriza ([CB-3](#cb-3)).

<a id="co-31"></a>
### CO-31 · Pago online del take-away
*Quién lo resuelve:* 🧑‍🍳 personal del bar → 🛠️ quien mantiene la app
- **Problema:** "El pago online no está disponible por ahora. Podés pagar al retirar.", "Tu pago se está procesando. Esperá el resultado antes de cambiar el medio de pago.", "Este pedido ya está pagado. Para cancelarlo comunicate con el bar.", o el pedido se cancela con "El pago no se aprobó a tiempo".
- **Causa:** sin `MP_ACCESS_TOKEN` o sin `SITE_URL` el pago online no se ofrece y se paga al retirar. Un pedido con pago online **no entra a la cola de cocina hasta que el pago se aprueba**. Un pago sin aprobar vence a los 30 minutos y el pedido se cancela.
- **Solución:** 1. Elegir "Pagar en el local". 2. Si se cobró y el pedido no aparece, ver [MP-1](#mp-1) y [MP-8](#mp-8). 3. Pedido ya pagado que hay que cancelar: lo rechaza el dueño y se devuelve solo ([PA-13](#pa-13)).

<a id="comensal-viandas"></a>
## Comensal · Viandas

<a id="co-32"></a>
### CO-32 · No puedo pedir la vianda
*Quién lo resuelve:* 🧑‍🍳 personal del bar / 👤 dueño desde el panel
- **Problema:** "Se está calentando la olla: todavía no se cargó la vianda de hoy.", "Ya cerraron los pedidos de viandas para ese día.", "Solo se pueden pedir viandas para hoy y mañana.", "No queda cupo de {plato}.", "Solo quedan N viandas de ese plato.", "La cantidad tiene que ser entre 1 y 10.", "Elegí una guarnición de ese plato.", "Necesitamos un teléfono de contacto: cargalo en tu cuenta o en el pedido." o "Tenés que ingresar para hacer esto."
- **Causa:** pedir una vianda **requiere cuenta**. Se pide para hoy o mañana, hasta la hora de cierre; el cupo se descuenta al confirmar; la guarnición debe ser de ese plato.
- **Solución:** 1. Ingresar (Google o código por email). 2. Elegir otro día ("Próximo día disponible: …") u otro plato. 3. El dueño carga los platos del día y el cupo en **Panel → Viandas** ([PA-17](#pa-17)).

<a id="comensal-perfil-y-textos"></a>
## Comensal · Perfil y textos

<a id="co-33"></a>
### CO-33 · Perfil, teléfono y baja
*Quién lo resuelve:* 🧑‍🍳 personal del bar → 🛠️ quien mantiene la app
- **Problema:** al registrarse o corregir datos aparece "Revisá los datos: algo no está bien."; al pedir la baja, "No pudimos completar la baja. Probá de nuevo en un ratito."; la política dice "Política de privacidad (texto pendiente)".
- **Causa:** el teléfono (opcional) se valida como el de take-away: +54 y 10 dígitos; el nombre es obligatorio. El registro exige aceptar la política de privacidad vigente: **el texto legal todavía no está publicado** (es un marcador). La baja borra datos personales y conserva pagos y registros contables sin datos personales; si la persona también es personal del bar, se conservan su cuenta de ingreso y su acceso.
- **Solución:** 1. Corregir el teléfono con código de área, por ejemplo "+54 11 5555-1234". 2. Reintentar la baja en un rato; si repite, escalar. 3. El texto legal es una tarea pendiente del dueño y quien mantiene la app.

<a id="co-34"></a>
### CO-34 · Textos largos, emojis y pegados
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** un campo no deja escribir más, o rechaza un texto que "parece corto".
- **Causa:** los límites cuentan **caracteres visibles** (un emoji cuenta 1): nota de pedido 140, "Otro" del llamado 80, nombre de persona en mesa 30, nombre en take-away o reserva 60, motivo de anulación/cierre 500, nombre de plato 100.
- **Solución:** 1. Acortar. 2. En las notas, escribir lo esencial ("sin cebolla"). 3. Si un contador muestra algo raro, recargar la página y reportar (hubo un contador que contaba mal con emojis; se corrigió).

<a id="co-35"></a>
### CO-35 · Recibo que no se descarga
*Quién lo resuelve:* 🧑‍🍳 personal del bar → 🛠️ quien mantiene la app
- **Problema:** "No pudimos preparar el recibo. Probá de nuevo." o "Este pago todavía no tiene recibo."
- **Causa:** el recibo se genera cuando el pago queda aprobado; si se pidió antes, no existe todavía. Un fallo al generarlo se reintenta desde el servidor.
- **Solución:** 1. Tocar "Reintentar" tras un minuto. 2. Si el pago está aprobado y no hay recibo después de un rato, escalar con el número de pedido.

---

<a id="mozo-mesas-y-comandas"></a>
## Mozo · Mesas y comandas

<a id="mz-1"></a>
### MZ-1 · No puedo abrir la mesa
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "Indicá una cantidad de comensales entre 1 y 50.", "La mesa ya está abierta." o "La mesa no está activa."
- **Causa:** la cantidad es obligatoria (entero de 1 a 50); una mesa no puede tener dos sesiones abiertas; una mesa **inactiva** no se abre.
- **Solución:** 1. Escribir la cantidad. 2. Si "ya está abierta", entrar a esa mesa en Mis mesas. 3. Si no está activa, el dueño la activa en **Panel → Salón** ([PA-10](#pa-10)).

<a id="mz-2"></a>
### MZ-2 · Cerrar mesa: ¿qué pasa con lo que falta preparar?
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** al tocar "Cerrar mesa" la app pregunta "¿Cerrar la mesa?" y avisa "Hay N ítems sin preparar: se anulan con motivo «mesa cerrada» y salen de la cocina."
- **Causa:** al cerrar, todos los ítems que todavía están **pendientes o en preparación** se anulan solos con motivo "mesa cerrada" (queda registrado en Auditoría), y desaparecen de la cola de cocina y barra. Los ítems ya **pagados** no se anulan: hace falta devolución. Cerrar también revoca todos los accesos de los comensales.
- **Solución:**
  1. Si los ítems siguen pendientes de verdad, tocar "No, volver" y entregarlos o cobrarlos antes.
  2. Si da igual, "Sí, cerrar mesa".
  3. Para un ítem pagado y sin preparar en una mesa cerrada, el dueño registra la devolución ([PA-23](#pa-23)): cocina ya no lo ve.

<a id="mz-3"></a>
### MZ-3 · Cerrar mesa pide un motivo
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** aparece "La mesa tiene saldo pendiente: indicá el motivo para cerrarla." y el campo "Motivo del cierre" ("Cerrar con motivo"); o "El motivo no puede superar los 500 caracteres."
- **Causa:** si después de anular los ítems sin preparar todavía queda saldo > 0, el cierre exige un motivo (queda auditado). Una mesa totalmente cobrada, o cuyo único saldo son ítems sin preparar, se cierra sin motivo.
- **Solución:** 1. Cobrar lo que falta ([MZ-12](#mz-12)) o escribir el motivo real (hasta 500 caracteres) y tocar "Cerrar con motivo". 2. Si la mesa dice que hay pago en curso, ver [MZ-4b](#mz-4b).

<a id="mz-4"></a>
### MZ-4 · Cambiar comensales
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "La mesa ya está dividida en N partes: no se puede bajar de N comensales." o "La mesa tiene N nombres cargados: no se puede bajar de N comensales." o "La cantidad de comensales tiene que ser un entero entre 1 y 50."
- **Causa:** los comensales limitan las partes iguales y los nombres de la mesa; no se puede bajar por debajo de lo ya fijado. Subir sí.
- **Solución:** 1. Subir la cantidad en la mesa abierta ("Uno más", Guardar). 2. Para bajar, primero hay que dejar de usar esas partes o nombres (no se puede deshacer una división ya empezada a pagar).

<a id="mz-4b"></a>
### MZ-4b · No se puede cerrar ni tocar descuentos: "pago en curso"
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "La mesa tiene un pago en curso: esperá a que se resuelva antes de cerrarla." / "…antes de modificar descuentos." / "La mesa tiene un pago en proceso: esperá a que se resuelva antes de cobrar." Y en la cuenta: "Hay comensales pagando desde el celular. Hasta que se resuelva no se puede cerrar la mesa."
- **Causa:** un comensal inició un pago (Mercado Pago pendiente o pedido de pago al mozo) que reserva saldo.
- **Solución:**
  1. En la cuenta de la mesa mirar **"Quieren pagar"** (efectivo/tarjeta): tocar "Cobrado" si ya cobraste o "Cancelar" ([MZ-15](#mz-15)).
  2. Mirar **"Pagos con Mercado Pago pendientes"**: "Cancelar pago" ([MZ-16](#mz-16)). Un pago de mesa vence solo a los 15 minutos.
  3. Reintentar cerrar o cobrar.

<a id="mz-5"></a>
### MZ-5 · Pedidos de ingreso y dispositivos
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "Ese pedido ya no está pendiente." al aceptar o rechazar; o "Ese acceso ya no está activo." al revocar.
- **Causa:** el pedido venció (10 minutos), lo resolvió otro mozo, o el comensal volvió a pedir ingreso (el nuevo reemplaza al anterior).
- **Solución:** 1. Mirar la lista actualizada: el pedido vigente tiene "Aceptar". 2. Si el comensal ya entró, no hace falta nada.

<a id="mz-6"></a>
### MZ-6 · Cargar la comanda: errores al enviar
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "Elegí las opciones obligatorias.", ""{plato}" está agotado.", ""{plato}" no está disponible.", "Faltan elegir variantes de "{plato}".", "La cantidad tiene que ser un número entero de 1 a 99.", "El pedido puede tener hasta 50 ítems. Dividilo en dos pedidos." o "Las notas tienen hasta 140 caracteres."
- **Causa:** el servidor valida contra la carta **ahora**: un plato agotado, desactivado o con una variante obligatoria sin elegir se rechaza.
- **Solución:** 1. Quitar el plato o elegir su variante. 2. Dividir comandas muy grandes. 3. Si el plato debería estar, el dueño lo pone "Disponible" ([PA-9](#pa-9)).

<a id="mz-7"></a>
### MZ-7 · Comandas "Por enviar" o "No salió: hay que revisar"
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** la mesa muestra "Por enviar", o un recuadro rojo "No salió: hay que revisar".
- **Causa:** "Por enviar": no hay conexión; la comanda está guardada en ese celular y la cocina todavía no la tiene. "No salió": llegó al servidor y la rechazó, con el motivo a la vista (un producto agotado, la mesa se cerró).
- **Solución:**
  1. "Por enviar": **no volver a cargarla**, sale sola al volver la conexión. Si es urgente, avisar a la cocina de palabra.
  2. "No salió": tocar "Pasar a la comanda", corregir y enviar de nuevo. Si la mesa está cerrada, abrirla primero.
  3. "No pudimos confirmar si llegó": tocar "Reintentar"; no se duplica.
  4. No borrar los datos del navegador de ese celular mientras haya algo por enviar: vive solo ahí.

<a id="mz-8"></a>
### MZ-8 · Anular un ítem
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "Indicá el motivo.", "Registrá la devolución antes de anular un ítem cobrado.", "La mesa no está abierta." o "Ese cambio no se puede hacer en este estado."
- **Causa:** la anulación exige motivo; un ítem ya **cobrado** no se anula sin devolución; en una mesa cerrada no se anula ni entrega nada; un ítem ya anulado o de un pedido cancelado no vuelve a anularse. Si el ítem estaba en preparación, la cocina recibe el aviso.
- **Solución:** 1. Elegir el motivo ("Error al cargar", "El cliente cambió de idea", "Sin stock" u "Otro"). 2. Si está cobrado, el dueño registra la devolución primero ([PA-23](#pa-23)). 3. En mesa cerrada, no hay nada que hacer en la cola: ya salió.

<a id="mz-9"></a>
### MZ-9 · "No encontramos esa mesa" / "La mesa no está abierta"
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "No encontramos esa mesa" ("Volvé a Mis mesas y elegila de nuevo.") o "La mesa no está abierta" ("Abrila desde Mis mesas para cargarle pedidos.")
- **Causa:** URL vieja de una mesa, o la sesión ya se cerró.
- **Solución:** 1. "Volver a las mesas". 2. Abrir la mesa si hace falta ([MZ-1](#mz-1)).

<a id="mozo-cuenta-descuentos-y-cobros"></a>
## Mozo · Cuenta, descuentos y cobros

<a id="mz-10"></a>
### MZ-10 · Descuento rechazado por el formulario
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "El porcentaje tiene que estar entre 1 y 100.", "El monto tiene que ser mayor a cero.", "Escribí el motivo (hasta 500 caracteres).", "Elegí quién lo autorizó.", "Ese ítem ya está pagado: no se le puede aplicar un descuento.", "Ese ítem está anulado.", "No hay nada pendiente de pago para descontar." o "El monto no puede superar lo que se descuenta."
- **Causa:** el descuento exige tipo, valor, motivo y quién lo autorizó; no se aplica sobre lo ya pagado ni sobre ítems anulados.
- **Solución:** 1. Completar los cuatro campos. 2. Para un ítem ya pagado, el dueño usa una devolución ([PA-23](#pa-23)).

<a id="mz-11"></a>
### MZ-11 · No hay quién autorice / el descuento queda pendiente
*Quién lo resuelve:* 🧑‍🍳 personal del bar / 👤 dueño desde el panel
- **Problema:** "Todavía no hay nadie que pueda autorizar descuentos. El dueño tiene que darle el permiso a un rol en Roles." o "El descuento queda pendiente: espera la aprobación de un encargado y todavía no se descuenta."
- **Causa:** el selector "Autorizado por" lista solo a quienes tienen "Autorizar y aprobar descuentos". Si el bar activó **Límites por rol** (viene apagado) y el descuento supera el tope del rol del que lo carga, queda "Pendiente de aprobación": no resta hasta que alguien lo apruebe.
- **Solución:**
  1. Dueño: **Panel → Roles** → dar "Autorizar y aprobar descuentos" a un rol.
  2. Dueño o encargado: **Panel → Descuentos → "Para aprobar"** → "Aprobar" o "Rechazar" (con motivo opcional). Llega un aviso "Descuento para aprobar".
  3. Si al aprobar dice "No se puede aprobar: lo que alcanza este descuento ya está pagado." o "No se puede aprobar: el monto supera lo que queda por descontar.", rechazarlo y cargar uno nuevo.

<a id="mz-11b"></a>
### MZ-11b · Anular un descuento
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "No se puede anular: lo que alcanza este descuento ya está pagado."
- **Causa:** el descuento ya forma parte de lo cobrado.
- **Solución:** 1. Dejarlo. 2. Si fue un error, el dueño registra una devolución por la diferencia ([PA-23](#pa-23)).

<a id="mz-12"></a>
### MZ-12 · Cobro manual de la mesa
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "La mesa no tiene saldo para cobrar.", "El monto no puede superar lo que falta cobrar.", "Poné un monto mayor a cero, por ejemplo 2.500 o 2.500,50.", "La propina tiene que ser un monto válido.", "Poné un número entero entre 2 y N: no puede haber más partes que comensales." o "Ya se pagaron, o están en curso, todas las partes."
- **Causa:** el monto lo calcula el servidor a partir del saldo disponible; lo reservado por otros pagos no se cobra de nuevo. Con doble toque en "Cobrar" no se cobra dos veces (idempotente).
- **Solución:** 1. Mirar "Cómo viene el pago" (Pagado / Falta / En proceso / Reservado por comensales). 2. Cobrar solo lo que "Falta". 3. Si hay saldo "En proceso", resolverlo ([MZ-4b](#mz-4b)).

<a id="mz-13"></a>
### MZ-13 · Anular un cobro manual
*Quién lo resuelve:* 🧑‍🍳 personal del bar / 👤 dueño desde el panel
- **Problema:** "Indicá el motivo de la anulación.", "Un pago de Mercado Pago no se anula: se devuelve.", "Solo se pueden anular cobros manuales de una mesa." o "Ese cobro ya no se puede anular."
- **Causa:** solo los cobros hechos a mano en la mesa (efectivo, transferencia, tarjeta) se anulan, con motivo obligatorio (hasta 500 caracteres) y una sola vez.
- **Solución:** 1. Escribir el motivo en "Cobros registrados" → "Anular". 2. Si el pago fue por Mercado Pago, el dueño lo devuelve desde **Panel → Pagos** ([PA-23](#pa-23)).

<a id="mz-14"></a>
### MZ-14 · Asignar ítems a personas
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "Esa persona no es de esta mesa.", "Ese ítem está anulado: no se le puede asignar a nadie.", "Ese ítem ya está pagado, total o parcialmente: no se puede cambiar a quién se le asigna.", "Ese ítem tiene un pago en curso: no se puede cambiar a quién se le asigna." o "Alguien cambió de quién es este ítem; revisalo."
- **Causa:** la asignación se bloquea cuando el ítem ya tiene pago o pago en curso; dos personas editándolo a la vez pisan.
- **Solución:** 1. Reintentar cuando el pago se resuelva. 2. Si ya está pagado, no se reasigna.

<a id="mz-15"></a>
### MZ-15 · "Quieren pagar" (efectivo o tarjeta)
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** en la cuenta aparece "Quieren pagar": "Quiere pagar con efectivo/tarjeta", "Total a cobrar".
- **Causa:** el comensal pidió pagar con efectivo o tarjeta: la mesa reservó el saldo y el mozo recibió un llamado. El pedido no se vence solo.
- **Solución:** 1. Ir a la mesa y cobrar. 2. Tocar **"Cobrado"** ("Cobraste $X."). 3. Si se arrepintió, **"Cancelar"** ("Pedido cancelado."): libera el monto.

<a id="mz-16"></a>
### MZ-16 · Pagos con Mercado Pago pendientes de un comensal
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** el comensal no puede pagar o dice "Solo quien inició el pago puede cancelarlo: avisale al mozo." La mesa muestra "Pagos con Mercado Pago pendientes": "Preparando el pago", "Esperando el pago en Mercado Pago" o "Mercado Pago lo está procesando".
- **Causa:** hay un pago iniciado que reserva saldo.
- **Solución:** 1. Tocar **"Cancelar pago"**. Muestra "Cancelación pedida: se confirma con Mercado Pago antes de liberar el monto." 2. Si Mercado Pago ya cobró, **no se cancela**: se aplica a la mesa. 3. Si no se confirma ("No pudimos cancelar el pago en Mercado Pago. Probá de nuevo en unos minutos."), reintentar en unos minutos. No hay botón "Cobrado" para Mercado Pago: solo Mercado Pago aprueba.

<a id="mozo-llamados-y-listos"></a>
## Mozo · Llamados y listos para entregar

<a id="mz-17"></a>
### MZ-17 · "Listos para entregar" vacío o con pedidos que no entiendo
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "No hay pedidos esperando entrega." aunque cocina dice que sacó algo, o aparece un pedido y no se puede marcar.
- **Causa:** la lista muestra pedidos en estado "listo" y requiere el permiso de cargar pedidos; no muestra pedidos de **mesas cerradas**. Al marcar "Entregado" un pedido pasa sus ítems listos a entregados.
- **Solución:** 1. Verificar que la cocina haya marcado "Listo" ([CB-4](#cb-4)). 2. Si el pedido es de una mesa cerrada, ya no se entrega en la app. 3. Sin permiso → [AC-3](#ac-3).

<a id="mz-18"></a>
### MZ-18 · No suena o no me avisa el llamado
*Quién lo resuelve:* 🧑‍🍳 personal del bar → 🛠️ quien mantiene la app
- **Problema:** el comensal llamó y el mozo no se enteró.
- **Causa:** el sonido está apagado ("Activar sonido de llamados"; el navegador exige un toque para activar el audio y se recuerda **por dispositivo**), el celular no tiene avisos push activos, o está sin conexión. Un "Voy" no hace sonar; el mismo motivo vuelto a llamar después de un "Voy" sí. En pantalla aparece "Llamado nuevo".
- **Solución:** 1. En **Mis mesas**, tocar "Activar sonido de llamados". 2. Activar avisos en el dispositivo ([CX-3](#cx-3), [CX-4](#cx-4)). 3. Mirar siempre el contador de llamados en la tarjeta de la mesa. 4. Para responder, tocar **"Voy"** ("Listo, avisaste que vas."). Si dice "Ese llamado ya no está pendiente.", otro mozo ya lo atendió o se canceló al cerrar la mesa.

<a id="mz-19"></a>
### MZ-19 · Asociar reserva o beneficio del anfitrión
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "Esa reserva ya está asociada a una mesa.", "Esa reserva no es de hoy.", "Solo se puede asociar una reserva confirmada.", "La mesa ya tiene una reserva asociada.", "La mesa no tiene una reserva asociada.", "No se puede quitar la reserva: ya se aplicó el beneficio del anfitrión.", "Para el beneficio tienen que ser 5 o más presentes." (servidor: "El beneficio del anfitrión necesita 5 o más presentes."), "Marcá al menos un ítem del anfitrión." o "El beneficio del anfitrión ya se aplicó en esta mesa."
- **Causa:** la reserva debe ser de hoy, confirmada y libre; el beneficio (el anfitrión no paga lo suyo) es para grupos de 5 o más y se aplica **una vez por mesa**.
- **Solución:** 1. Elegir otra reserva en "Reserva de hoy" → "Asociar reserva". 2. Confirmar los presentes (mínimo 5) y marcar los ítems del anfitrión. 3. Si el beneficio se aplicó mal, anular ese descuento ([MZ-11b](#mz-11b)) lo deja disponible de nuevo.

---

<a id="cocina-y-barra"></a>
## Cocina y barra

La cocina ve su cola **sin importes** y solo cambia estados (no anula ni borra).

<a id="cb-1"></a>
### CB-1 · No veo comandas o veo las de otro sector
*Quién lo resuelve:* 🧑‍🍳 personal del bar / 👤 dueño desde el panel
- **Problema:** "Sin comandas" ("Las comandas nuevas van a entrar acá, en orden de llegada.") aunque hay trabajo, o aparecen solo algunos ítems.
- **Causa:** el filtro **Sector** (la elección se guarda en el dispositivo); un usuario con sectores asignados solo ve esos; los pedidos "listo" salen de la cola; los de mesas cerradas no se muestran.
- **Solución:** 1. Elegir "Todos mis sectores" / "Todos". 2. El dueño revisa **Panel → Usuarios → tocar al usuario → "Sectores que prepara"** ("Sin ninguno marcado, prepara en todos."). 3. Verificar el banner de conexión ([CX-1](#cx-1)).

<a id="cb-2"></a>
### CB-2 · Comidas que aparecen en barra (producto sin sector)
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** platos de cocina aparecen en la pantalla de **barra**. En la carta del panel el plato dice "Sin sector".
- **Causa:** regla `SECTOR_POR_DEFECTO`: un ítem cuyo producto **no tiene sector** (o cuyos sectores ya no existen) se guarda en el sector `barra` para que siempre caiga en alguna cola. Los pedidos ya creados no se reescriben.
- **Solución:**
  1. **Panel → Carta** → editar el plato → "Se prepara en" → marcar su sector (cocina, parrilla o barra).
  2. Revisar todos los platos marcados "Sin sector".
  3. Hasta corregirlo, la barra puede marcar "Listo" lo que no es suyo; o cocina verlo en "Todos".
  4. Ver también [AB-4](#ab-4).

<a id="cb-3"></a>
### CB-3 · Ítems "Demorado"
*Quién lo resuelve:* 🧑‍🍳 personal del bar / 🛠️ quien mantiene la app (ajustar el tiempo)
- **Problema:** una tarjeta o ítem se marca "Demorado".
- **Causa:** supera el tiempo de demora configurado (por defecto **20 minutos**) desde que entró. No hay pantalla para cambiarlo.
- **Solución:** 1. Priorizarlo y marcarlo "Empezar" / "Listo". 2. Si un ítem lleva horas o días "Demorado", es de una mesa abierta que quedó olvidada ([AB-2](#ab-2)). 3. Para cambiar los 20 minutos, quien mantiene la app edita `configuracion.demoraMinutos` en la fila de configuración de Convex ([DV-14](#dv-14)).

<a id="cb-4"></a>
### CB-4 · "Todo listo" / "Empezar todo" y pedido que no pasa a listo
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** al tocar "Todo listo" pide "¿Marcar todo como listo?"; o el pedido no figura en "Listos para entregar".
- **Causa:** "Todo listo" pide confirmación porque marca listos de una vez los ítems pendientes. Si el pedido tiene ítems de varios sectores avisa: "Se marcan listos los ítems de todos los sectores de este pedido (cocina, barra y el resto), no solo los de uno."; si no, "Se marcan listos los ítems de este sector que todavía no lo están." El pedido pasa a "listo" solo cuando **todos** sus ítems no anulados lo están.
- **Solución:** 1. Confirmar con "Sí, todo listo" solo si todo está terminado; si no, "No, volver". 2. Un ítem listo de a uno: botón "Listo". 3. Si otro sector no terminó, el pedido no aparece en "Listos".

<a id="cb-5"></a>
### CB-5 · Otro dispositivo ya lo marcó
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** se toca "Listo" y no pasa nada visible, o el ítem salta de estado solo.
- **Causa:** dos pantallas (cocina y barra, o dos tablets) movieron el mismo ítem. El servidor responde "Ese cambio no se puede hacer en este estado." y la pantalla **lo ignora a propósito** (no es un error para el cocinero); la cola en vivo ya muestra el estado nuevo.
- **Solución:** nada: mirar el estado actual del ítem. Un doble toque en "Listo" tampoco da error.

<a id="cb-6"></a>
### CB-6 · "No pudimos cargar la cola"
*Quién lo resuelve:* 🧑‍🍳 personal del bar → 🛠️ quien mantiene la app
- **Problema:** "No pudimos cargar la cola. Revisá la conexión e intentá de nuevo." con botón "Reintentar".
- **Causa:** falló la conexión con Convex o la query de la cola.
- **Solución:** 1. Revisar wifi y tocar "Reintentar". 2. Recargar la página. 3. Si repite con internet bien, escalar ([DV-8](#dv-8)).

<a id="cb-7"></a>
### CB-7 · Pedidos de mesas cerradas
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** un pedido desapareció de la cola, o no se puede marcar un ítem y aparece "Ese cambio no se puede hacer en este estado."
- **Causa:** la mesa se cerró: los ítems sin preparar se anularon con motivo "mesa cerrada" y la cola no incluye mesas cerradas. Los ítems ya **pagados** pero sin preparar se **ocultan** (no se anulan: haría falta devolver).
- **Solución:** 1. No preparar ese pedido. 2. Si el cliente igual lo espera, el mozo reabre el tema con él y el dueño resuelve el pago ([PA-23](#pa-23)).

<a id="cb-8"></a>
### CB-8 · Errores de sector o de permiso
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** "Ese ítem es de otro sector.", "No tenés asignado ese sector." o "No tenés permiso para esto".
- **Causa:** el usuario tiene sectores asignados y toca algo ajeno (incluido "Todo listo" de un pedido que abarca varios sectores); la cocina no ve cuentas ni importes.
- **Solución:** 1. El dueño ajusta los sectores en **Panel → Usuarios → tocar al usuario → "Sectores que prepara"**. 2. Pedirle a un compañero del otro sector que lo marque.

<a id="cb-9"></a>
### CB-9 · El sonido de comandas no suena
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** entra una comanda y no suena ("Entró una comanda nueva." se ve en pantalla).
- **Causa:** el sonido está en "Activar sonido" (apagado) o el navegador bloquea el audio hasta que se toca la pantalla; la preferencia es por dispositivo.
- **Solución:** 1. Tocar "Activar sonido". 2. No depender del sonido: la información está siempre en pantalla.

---

<a id="panel-carta"></a>
## Panel · Carta

<a id="pa-1"></a>
### PA-1 · Precio inválido
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** "Ingresá un precio mayor a cero, por ejemplo 1500 o 1.500,50."
- **Causa:** el precio debe ser mayor a cero y no superar $100.000.000.
- **Solución:** escribirlo en pesos con coma decimal si hace falta (1.500,50).

<a id="pa-2"></a>
### PA-2 · No puedo borrar un plato con ventas o una categoría con platos
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** "Este plato tiene ventas y no se puede borrar. Desactivalo y deja de verse en la carta." / "La categoría todavía tiene platos: movelos o borralos antes."
- **Causa:** los platos vendidos se conservan por historia; las categorías no se borran con platos adentro.
- **Solución:** 1. Plato: botón "Desactivar". 2. Categoría: mover o borrar sus platos y recién ahí "Borrar".

<a id="pa-3"></a>
### PA-3 · No puedo borrar un plato o categoría que usa una promo
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** "Este producto está en la promo "{nombre}". Sacalo de la promo o eliminá la promo antes de borrarlo." / "Esta categoría está en la promo "{nombre}". Sacala de la promo o eliminá la promo antes de borrarla."
- **Causa:** hay una promo no eliminada que referencia ese plato o categoría (se evita dejar referencias rotas).
- **Solución:** 1. **Panel → Promos** → editar la promo nombrada y sacar el plato/categoría, o "Borrar" la promo. 2. Volver a borrar.

<a id="pa-4"></a>
### PA-4 · "Alguien cambió esto mientras editabas; quedó tu versión."
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** aparece ese aviso en la carta.
- **Causa:** dos personas editaron lo mismo; gana el último guardado.
- **Solución:** revisar que lo guardado sea lo que querías y, si no, corregir. Cada cambio de precio queda en Auditoría.

<a id="pa-5"></a>
### PA-5 · Aumento masivo de precios
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** "Los precios cambiaron, revisá la vista previa de nuevo", "Ingresá un porcentaje distinto de cero, entre -90 y 100, con hasta dos decimales.", "Ningún precio cambia con ese porcentaje." o "No hay platos en este alcance."
- **Causa:** entre la vista previa y "Aplicar aumento" alguien cambió un precio; el porcentaje está fuera de rango; el redondeo es al múltiplo de $10 más cercano (un porcentaje chico puede no mover nada).
- **Solución:** 1. Tocar "Ver vista previa" otra vez y confirmar. 2. Usar un porcentaje entre -90 y 100. 3. Los pedidos ya cargados **no cambian** de precio.

<a id="pa-6"></a>
### PA-6 · Fotos de platos
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** "La foto tiene que ser JPG, PNG o WebP." o "La foto pesa más de 5 MB. Probá con una más liviana."
- **Causa:** límites de formato y tamaño. La foto es opcional: sin foto también se pide.
- **Solución:** convertir o reducir la foto y subirla de nuevo.

<a id="pa-7"></a>
### PA-7 · Variantes y adicionales
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** "El mínimo es 0 o más, el máximo es 1 o más, y el mínimo no puede pasar al máximo." o "El adicional tiene que ser un importe de cero o más."
- **Causa:** reglas del grupo de variantes (obligatorio, mínimo, máximo).
- **Solución:** corregir los números del grupo ("Agregar grupo") y del precio adicional.

<a id="pa-8"></a>
### PA-8 · Nombre repetido o inválido (categoría, sector, rol)
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** "Ya existe un sector con ese nombre.", "Ya existe un rol con ese nombre.", "Poné un nombre." o "El nombre puede tener hasta 40 caracteres."
- **Causa:** los nombres son únicos sin importar mayúsculas ni espacios; los de roles de sistema (p. ej. "Dueño") están reservados.
- **Solución:** elegir otro nombre.

<a id="pa-9"></a>
### PA-9 · Plato "Agotado" que no vuelve, o que vuelve solo
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** un plato sigue "Agotado" o vuelve a estar disponible cuando no se quería.
- **Causa:** **"Agotado hoy"** vence solo al cierre del día del bar; **"Hasta nuevo aviso"** no vence nunca.
- **Solución:** 1. **Panel → Carta → plato → Disponibilidad**. 2. "Disponible" ("Vuelve a estar disponible.") para reponerlo ya. 3. Si querés que siga agotado mañana, elegir "Hasta nuevo aviso".

<a id="panel-salon-y-qr"></a>
## Panel · Salón y QR

<a id="pa-10"></a>
### PA-10 · Crear mesas y sectores
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** "Indicá al menos una mesa.", "El número de mesa tiene que ser un entero entre 1 y 999.", "Ya existe la mesa N." o "Ese sector no está activo."
- **Causa:** el campo "Mesa o rango" (5 o 1-15) debe tener números válidos y no repetidos; un sector inactivo no puede asignarse. Con un error de validación, a veces queda a la vista **un error viejo del servidor** ([AB-1](#ab-1)).
- **Solución:** 1. Corregir el rango. 2. Activar el sector. 3. Ver "Solo lectura" abajo si no podés editar: "Podés ver las mesas, pero solo quien administra el local puede modificarlas."

<a id="pa-11"></a>
### PA-11 · Hoja de QR
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** "No hay mesas activas para imprimir." o el QR no se genera ("Preparando QR…" eterno).
- **Causa:** no hay mesas activas; o falla la carga de la página.
- **Solución:** 1. Activar mesas. 2. Recargar. 3. Para el QR general de la carta: **Panel → QR de la carta** ("Dirección de la carta" se muestra en pantalla: verificar que sea la dirección pública).

<a id="panel-take-away"></a>
## Panel · Take-away

<a id="pa-12"></a>
### PA-12 · Configuración, horario y pausa
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** "Revisá el horario: hay franjas repetidas.", "Revisá el horario: cada franja necesita día y horas válidas (HH:MM) distintas.", "Los minutos tienen que ser un número entero entre 1 y 240.", "El horario puede tener hasta 50 franjas." Los clientes ven el take-away cerrado o pausado ([CO-26](#co-26)).
- **Causa:** cada franja necesita día, "desde" y "hasta" distintos; sin horario, el take-away está cerrado. Una franja puede terminar después de medianoche ("termina al día siguiente").
- **Solución:** 1. **Panel → Take away → "Configurar"**: corregir y "Guardar" ("Configuración guardada."). 2. Pausa: botón "Pausar" / "Reanudar"; el cartel dice "Take away pausado: no se reciben pedidos." o "Take away activo." 3. Ambos cambios quedan en Auditoría.

<a id="pa-13"></a>
### PA-13 · Rechazar un pedido ya pagado online
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** al rechazar un pedido pagado online aparece "El pedido ya está pagado: se devuelve el total por Mercado Pago."
- **Causa:** es lo esperado: rechazar un pedido pagado online crea **una devolución automática del total** por Mercado Pago (una sola vez, aunque se rechace dos veces) y queda auditada.
- **Solución:** 1. Elegir el motivo ("Sin stock", "Cocina saturada", "Estamos por cerrar" u "Otro") y "Confirmar". 2. Verificar en **Panel → Pagos** que la devolución figure "Devuelta" (o "Pendiente" un rato). 3. Si Mercado Pago no pudo devolverla, el pago queda **en revisión**: ver [MP-9](#mp-9). Un pedido sin pagar o a pagar al retirar se rechaza sin devolución.

<a id="pa-14"></a>
### PA-14 · "Para revisar": pedidos que nadie retiró
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** aparecen pedidos en la columna **"Para revisar"**.
- **Causa:** cada 15 minutos un cron marca los pedidos abiertos cuyo retiro es anterior al último cierre del día (nadie los retiró).
- **Solución:** rechazarlos con motivo (devuelve si estaban pagados online) o entregarlos si el cliente vino tarde.

<a id="pa-15"></a>
### PA-15 · Cobrar o entregar un pedido
*Quién lo resuelve:* 👤 dueño desde el panel / 🧑‍🍳 personal del bar
- **Problema:** "Elegí cómo se cobró: efectivo o transferencia.", "Este pedido ya está cobrado.", "Este pedido ya está pagado online: no se registra otro cobro." o "Este pedido todavía espera el pago online."
- **Causa:** un pedido pagado online no se cobra de nuevo; un pago al retirar exige elegir cómo se cobró; un pedido con pago online sin aprobar **no aparece** en la cola.
- **Solución:** 1. Pago al retirar: "Cobrar efectivo" / transferencia y "Entregar y cobrar". 2. Pago online: "Entregar". 3. Si el cliente dice que pagó y no aparece: [MP-1](#mp-1).

<a id="panel-reservas"></a>
## Panel · Reservas

<a id="pa-16"></a>
### PA-16 · No se puede bajar mesas ni achicar el horario
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** "No se puede bajar a N mesas: la noche del … ya tiene N mesas reservadas. Cancelá reservas o elegí un número mayor." o "No se puede achicar el horario a HH:MM–HH:MM: N reservas vigentes quedan fuera de ese horario. Cancelalas primero o ampliá el horario."
- **Causa:** decisión del dueño: no se puede dejar el cupo o el horario por debajo de lo ya reservado.
- **Solución:** 1. Panel → Reservas → Agenda: cancelar las reservas afectadas (o hablar con los comensales). 2. Volver a guardar en "Configuración".

<a id="pa-16b"></a>
### PA-16b · Ajustes de reservas inválidos y estados de la reserva
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** "Revisá el horario: desde y hasta se escriben como HH:MM y desde tiene que ser anterior a hasta.", "Las mesas para reservas son un número entero, de 1 a 200.", "Personas por mesa es un número entero, de 1 a 20.", "Revisá los ajustes: tolerancia 1 a 240 minutos, ventana 1 a 365 días y límite por teléfono 1 a 20.", "La hora de la reserva todavía no llegó: no se puede marcar como no presentada." o "Esa reserva no puede pasar a ese estado."
- **Causa:** reglas de validación; "No se presentó" solo se marca pasada la hora.
- **Solución:** corregir el valor; para "No se presentó", esperar a la hora; usar "Llegó" si el cliente vino. Una reserva telefónica ("Nueva reserva" → "Cargar reserva") sigue las mismas reglas y muestra "Sin lugar para N esa noche" si no hay cupo.

<a id="panel-viandas"></a>
## Panel · Viandas

<a id="pa-17"></a>
### PA-17 · Cargar el menú del día
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** "Ya cargaste un plato con ese nombre ese día.", "El cupo no puede ser menor a las viandas ya pedidas (N).", "El cupo no puede superar las 500 viandas por plato.", "El cupo tiene que ser un número entero mayor o igual a 1.", "Ese plato ya tiene pedidos: no se puede quitar.", "Ese día ya tiene platos cargados.", "El día que querés copiar no tiene platos.", "Ese día ya pasó.", "La franja de retiro tiene que terminar después de empezar.", "El cierre tiene que ser anterior al inicio de la franja de retiro.", "Los pedidos de viandas se gestionan desde Viandas."
- **Causa:** reglas del menú: nombre único por día (sin importar mayúsculas), cupo 1 a 500 y no menor a lo pedido; un plato con pedidos no se quita; el cierre es antes del retiro. Cambiar el precio de un plato no cambia pedidos ya hechos.
- **Solución:** 1. Corregir el dato. 2. Plato con pedidos: bajar el cupo no se puede por debajo de lo pedido; cancelar los pedidos si hace falta. 3. Franja y cierre: **Horario de viandas** (se guarda "Horario guardado." y queda auditado). Un pedido de vianda se entrega con "Entregar" (pago online) o "Entregar y cobrar".

<a id="panel-promos-y-descuentos"></a>
## Panel · Promos y descuentos

<a id="pa-18"></a>
### PA-18 · No se guarda la promo
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** "Poné un nombre para la promo.", "El nombre de la promo puede tener hasta 80 caracteres.", "El porcentaje tiene que estar entre 1 y 100.", "El monto tiene que ser un importe entero mayor a 0.", "Elegí al menos un producto." / "Elegí al menos una categoría.", "Alguno de los productos no existe.", "La vigencia termina antes de empezar.", "Elegí al menos un día de la semana (0 a 6).", "El horario tiene que ser HH:MM.", "El horario tiene que empezar antes de terminar (no cruza la medianoche).", "El límite de usos tiene que ser un número entero mayor a 0.", "El límite de usos no puede superar 1.000.000.", "Una promo vencida no se puede editar.", "La vigencia de la promo ya terminó." o "Ese cambio de estado no está permitido."
- **Causa:** validaciones del formulario; una promo vencida no se reactiva ni se edita.
- **Solución:** 1. Corregir el campo. 2. Para una franja de madrugada, cargar **dos promos** (no cruza la medianoche). 3. Para sacar una promo vencida, "Borrar".

<a id="pa-19"></a>
### PA-19 · "La promo no se aplica"
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** el mozo carga el ítem y no aparece el descuento de la promo.
- **Causa:** las promos aplican **solo a lo que se carga en las mesas** (nunca take-away ni viandas), con el horario del bar al momento de cargar el ítem (20 a 23 h aplica hasta las 23:00:59); la promo debe estar "Activa" (no Borrador/Pausada/Vencida) y dentro de su vigencia y días; no se acumulan entre sí (gana la de mayor beneficio); se alcanzó el límite de unidades bonificadas; el 2x1 necesita un par del mismo producto; el ítem del anfitrión no recibe promos.
- **Solución:** 1. **Panel → Promos**: ver el estado ("Reanudar" si está pausada) y "unidades bonificadas". 2. Revisar días, horario y alcance ("Ver vista previa" antes de guardar). 3. Una promo no cambia lo ya cargado: se aplica a lo que se carga de ahí en más.

<a id="pa-20"></a>
### PA-20 · Límites por rol y aprobación de descuentos
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** descuentos que quedan "Pendiente de aprobación" sin que nadie los vea; o al guardar límites: "Ese rol no existe.", "Cada rol puede figurar una sola vez.", "El porcentaje máximo tiene que estar entre 1 y 100.", "El porcentaje máximo admite hasta 2 decimales." o "El monto máximo tiene que ser un importe entero mayor a 0."
- **Causa:** el interruptor "Pedir aprobación a los descuentos que superen el límite" **viene apagado**; con él prendido, un descuento que supera el tope del rol queda pendiente hasta que lo apruebe alguien con permiso. Quienes pueden aprobar no tienen límite; un rol sin tope no tiene límite.
- **Solución:** 1. **Panel → Descuentos → "Para aprobar"**: "Aprobar"/"Rechazar". 2. Ajustar topes en la solapa "Límites" y "Guardar límites". 3. Si los descuentos no te interesan controlar, dejar el interruptor "Apagado".

<a id="panel-pagos"></a>
## Panel · Pagos

<a id="pa-21"></a>
### PA-21 · Devolver un pago
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** "La devolución supera lo cobrado.", "El monto tiene que ser mayor a cero.", "Este pago no tiene un id de Mercado Pago para devolverlo." o "Ese cambio no se puede hacer en este estado."
- **Causa:** la suma devuelta nunca supera lo cobrado (las devoluciones pendientes reservan su monto); solo se devuelven pagos cobrados o devueltos en parte; un pago manual no tiene id de Mercado Pago (la devolución en efectivo se hace en persona).
- **Solución:** 1. **Panel → Pagos** → pago → monto (no más que el restante) → motivo ("Plato frío o mal hecho", "Sin stock", "Cobro equivocado", "Pedido cancelado" u "Otro") → "Confirmar devolución". 2. Pago manual: la devolución queda "Devuelta" al instante y se da el dinero en mano. 3. Pago de Mercado Pago: queda "Pendiente" hasta que Mercado Pago confirma ([MP-9](#mp-9)).

<a id="pa-22"></a>
### PA-22 · Pago "en revisión"
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** un pago aparece marcado **en revisión** (filtro "Solo en revisión", contador en la pestaña Pagos) con un título corto y una frase que dice qué hacer.
- **Causa:** el monto, la moneda, el estado o la referencia que informó Mercado Pago no coinciden con lo esperado (ver tabla en [MP-8](#mp-8)). El dueño recibe un aviso.
- **Solución:** 1. Abrir el pago y leer la frase y el "Detalle técnico" (id de Mercado Pago). 2. Hacer lo que dice (devolver lo que sobra, revisar en Mercado Pago). 3. Tocar **"Marcar como solucionado"**, escribir el motivo ("Ej.: Devolví el pago repetido") y "Confirmar" ("Revisión resuelta."). Devolver **no** limpia la marca: se resuelve aparte. 4. Si dice "Este pago no está en revisión.", ya lo resolvió otra persona.

<a id="pa-23"></a>
### PA-23 · Cobré de más / un ítem pagado se anuló
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** hay que devolver plata de un pedido de mesa (ítem pagado y anulado, descuento tardío, cobro equivocado).
- **Causa:** anular un ítem cobrado o un descuento ya pagado no devuelve plata solo.
- **Solución:** 1. Para un cobro manual de mesa: anular el cobro ([MZ-13](#mz-13)). 2. Para Mercado Pago o un monto parcial: **Panel → Pagos → devolución** ([PA-21](#pa-21)). 3. Dejar un motivo claro: queda en Auditoría.

<a id="panel-usuarios-y-roles"></a>
## Panel · Usuarios y roles

<a id="pa-24"></a>
### PA-24 · Invitar o cambiar al personal
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** "Eso ya existe." al invitar; "No podés modificar tu propia membresía."; "No podés modificar a alguien con más permisos que vos."; "No podés otorgar permisos que no tenés."; o "Ese cambio no se puede hacer en este estado."
- **Causa:** ese email ya tiene una invitación o cuenta; no podés tocarte a vos ni a alguien con más permisos, ni dar permisos que no tenés. Desactivar solo vale para cuentas "Activa"; reactivar para "Desactivada"; revocar para "Invitada".
- **Solución:** 1. Buscar al usuario en la lista y usar su acción (Cambiar rol, Desactivar, Reactivar, Revocar invitación). 2. Pedirle a un dueño con más permisos que lo haga. 3. Si invitaste el email equivocado: "Revocar invitación" y volver a invitar.

<a id="pa-25"></a>
### PA-25 · "Tiene que quedar al menos un dueño activo."
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** al desactivar o bajar de rol al último dueño aparece "Tiene que quedar al menos un dueño activo."
- **Causa:** el sistema exige siempre un dueño activo. Una invitación con rol Dueño **no** cuenta.
- **Solución:** 1. Invitar al nuevo dueño (rol "Dueño"). 2. Esperar a que ingrese y su cuenta pase a "Activa" ([AC-4](#ac-4)). 3. Recién entonces cambiar o desactivar al anterior. El rol Dueño es de sistema: "El rol Dueño es de sistema y no se puede editar."

<a id="pa-26"></a>
### PA-26 · Crear o editar roles
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** "Ya existe un rol con ese nombre." o el rol no se crea.
- **Causa:** el nombre visible es único (sin mayúsculas ni espacios); la clave solo admite "Minúsculas, números, guion o guion bajo" (ej.: barra); el nombre llega a 60 caracteres. Algunos permisos de la lista **no tienen pantalla** todavía ([AB-5](#ab-5)).
- **Solución:** elegir otro nombre o clave; marcar solo permisos de funciones que existen.

<a id="panel-auditoria"></a>
## Panel · Auditoría

<a id="pa-27"></a>
### PA-27 · Auditoría no carga o está vacía
*Quién lo resuelve:* 👤 dueño desde el panel → 🛠️ quien mantiene la app
- **Problema:** "No pudimos cargar el registro. Probá de nuevo en un ratito.", "No hay registros con estos filtros." o "La fecha «Desde» es posterior a «Hasta»."
- **Causa:** falla de red; filtros que no matchean; rango invertido. Los registros **no se pueden editar ni borrar**.
- **Solución:** 1. "Probar de nuevo". 2. "Limpiar filtros". 3. Corregir el rango. 4. "Cargar más" para páginas siguientes ("No hay más registros." al final).

---

<a id="acceso-y-sesion"></a>
## Acceso y sesión (Clerk)

<a id="ac-1"></a>
### AC-1 · No puedo ingresar
*Quién lo resuelve:* 🧑‍🍳 personal del bar → 🛠️ quien mantiene la app
- **Problema:** "Tenés que ingresar" ("Esta sección es para el personal. Ingresá con tu cuenta para seguir."), "No pudimos verificar tu cuenta. Probá de nuevo en un ratito." o "El ingreso no está habilitado en este entorno."
- **Causa:** sin sesión; fallo momentáneo al verificar la cuenta; o Clerk no está configurado en este entorno (falta `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`/`CLERK_SECRET_KEY`).
- **Solución:** 1. Tocar "Ingresar" (Google o código por email). 2. Reintentar en un rato. 3. Si dice "no está habilitado en este entorno", escalar ([DV-5](#dv-5)).

<a id="ac-2"></a>
### AC-2 · "Te estamos llevando a tu sección…" y no avanza
*Quién lo resuelve:* 🛠️ quien mantiene la app
- **Problema:** después de ingresar queda "Te estamos llevando a tu sección…" (pasa por "Verificando tu acceso…"), o termina en "No pudimos verificar tu cuenta."
- **Causa:** la sesión de Clerk no llega a validarse en Convex. Lo más probable es que `CLERK_JWT_ISSUER_DOMAIN` del deployment no coincida con la instancia de Clerk o falte la integración "convex" ([DV-6](#dv-6)); sin una causa más específica en el código, es un diagnóstico probable, no certero.
- **Solución:** 1. Probar cerrar sesión ("Salir") y volver a ingresar. 2. Escalar con la hora y el entorno ([DV-6](#dv-6)). 3. Mientras tanto, el personal puede seguir en otro dispositivo que ya tenga sesión.

<a id="ac-3"></a>
### AC-3 · "Esta sección no es para tu cuenta" / sin permiso
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** "Esta sección no es para tu cuenta" ("Todavía no sos parte del personal o tu rol no incluye esta sección. Si es un error, avisale al dueño."), "No tenés permiso para esto", "No tenés permiso para gestionar promos." o "No tenés permiso para gestionar reservas.", o "Solo lectura: pedíle permiso al dueño".
- **Causa:** la cuenta no es personal, o su rol no tiene el permiso de esa sección. La app lleva a cada uno a su pantalla: panel si tiene algún permiso de gestión, si no mozo (abrir mesas), si no cocina (preparar comandas), si no el inicio.
- **Solución:** 1. El dueño abre **Panel → Usuarios**: verifica que esté "Activa" y con el rol correcto. 2. Agregar "Permisos extra" si es puntual, o ajustar el rol en **Roles**. 3. La persona sale y vuelve a entrar.

<a id="ac-4"></a>
### AC-4 · La invitación no se activa
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** invitaste a alguien ("Listo. Cuando ingrese con ese email, queda con acceso.") y entra pero cae en "Esta sección no es para tu cuenta". Sigue como "Invitada".
- **Causa:** la invitación se activa solo cuando ingresa con **ese mismo email** y Clerk lo marca como **verificado**. Si usó otro email (otra cuenta de Google) o no lo verificó, queda como cliente.
- **Solución:** 1. Confirmar con la persona el email exacto. 2. Si es otro: "Revocar invitación" e invitar al correcto. 3. Que ingrese de nuevo con el email invitado (verificado).

<a id="ac-5"></a>
### AC-5 · Cuenta desactivada
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** alguien trabajaba y ahora es rechazado en cada acción.
- **Causa:** el dueño la desactivó ("Pierde el acceso en su próxima acción."). Las sesiones abiertas se cortan en la siguiente acción.
- **Solución:** **Panel → Usuarios → tocar al usuario → "Reactivar"** ("Cuenta reactivada."). Que salga y vuelva a entrar.

<a id="ac-6"></a>
### AC-6 · "La sesión / mi mesa / mi carrito no aparecen en otro navegador o dispositivo"
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** en otro celular o navegador hay que volver a ingresar, el comensal no está en su mesa, el carrito está vacío, "Tus pedidos" no lista nada, o la comanda a medio armar desapareció.
- **Causa:** la sesión de Clerk y varios datos viven **en cada navegador**, no en la cuenta: el acceso a la mesa (un solo acceso por dispositivo), el nombre "Soy …", el carrito y los pedidos de take-away (`takeaway:carrito`, `takeaway:pedidos`, hasta 10 enlaces), la comanda a medio cargar de cada mesa, y las preferencias de sonido y de sector de cocina. Modo privado o borrar datos los pierde. El seguimiento y las reservas se recuperan **con su enlace**.
- **Solución:** 1. Ingresar de nuevo en ese dispositivo. 2. Mesa: escanear el QR y pedir ingreso ([CO-4](#co-4)). 3. Take-away y reservas: abrir el enlace guardado. 4. Comanda: rearmarla en el dispositivo donde se está trabajando. 5. Cocina o mozo: volver a elegir sector y a activar el sonido.

<a id="ac-7"></a>
### AC-7 · Perfil y baja desde "Mi cuenta"
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "Ingresá para ver tu cuenta" o el registro no se completa.
- **Causa:** "Mi cuenta" necesita ingreso; registrarse como cliente pide nombre y aceptar la política (texto pendiente, ver [CO-33](#co-33)).
- **Solución:** ingresar con Google o con un código por email.

---

<a id="conexion"></a>
## Conexión

<a id="cx-1"></a>
### CX-1 · Banner "Sin conexión" en mozo, cocina o panel
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** una franja roja "Sin conexión". En mozo: "Seguí tomando pedidos: se mandan solos cuando vuelva." En cocina y panel: "Los cambios no se están guardando. Revisá el wifi o los datos."
- **Causa:** el dispositivo perdió internet. Solo las pantallas del mozo funcionan sin conexión; cocina y panel la necesitan.
- **Solución:**
  1. Revisar wifi o datos; acercarse al router. En el celular del mozo, probar con los datos móviles.
  2. **Mozo:** seguir trabajando. Se puede abrir mesas y tomar comandas; cobrar, cerrar, entregar y anular se habilitan al volver. La cocina no recibe nada hasta entonces: lo urgente, de palabra ([MZ-7](#mz-7)).
  3. **Cocina y panel:** no confiar en que lo tocado se guardó.
  4. Al volver el banner desaparece solo.
  5. Si el wifi funciona en otros equipos y este sigue igual: recargar la página.
  6. Si un celular no abre la app sin conexión: tiene que haber entrado antes a "Mis mesas" con internet, y se vuelve a pedir después de 24 horas sin conectarse.

<a id="cx-2"></a>
### CX-2 · La app instalada (PWA) se ve vieja o no cambia
*Quién lo resuelve:* 🧑‍🍳 personal del bar → 🛠️ quien mantiene la app
- **Problema:** después de una actualización, la app instalada muestra algo viejo (ícono, colores, una pantalla).
- **Causa:** el service worker solo guarda **archivos** (los hasheados, "para siempre"; los íconos y el manifest, con actualización en segundo plano): el cambio de marca llega **en la siguiente visita**. Las páginas y los datos vienen de la red, salvo la pantalla del mozo, que tiene una copia para cuando no hay conexión.
- **Solución:** 1. Cerrar la app del todo y volver a abrirla (una o dos veces). 2. Si sigue, recargar desde el navegador. 3. Último recurso: desinstalar y volver a agregarla a la pantalla de inicio. 4. Si es de todo el personal, avisar a quien mantiene la app: si cambió la estrategia de caché, se sube el nombre de la caché (`CACHE`) en `public/sw.js`.

<a id="cx-3"></a>
### CX-3 · Avisos: este navegador no los recibe
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** en "Avisos": "Este navegador no recibe avisos. En iPhone, agregá la app a la pantalla de inicio y abrila desde ahí.", "Bloqueaste las notificaciones. Habilitalas desde los ajustes del navegador y volvé a probar." o "No diste permiso para mostrar notificaciones."
- **Causa:** navegador sin soporte de push; **iPhone**: solo hay push con la app agregada a la pantalla de inicio y abierta desde ahí; permiso en "denegado".
- **Solución:** 1. iPhone: Compartir → agregar a la pantalla de inicio → abrir desde el ícono → "Activar avisos". 2. Bloqueado: ajustes del navegador/sitio → notificaciones → permitir, y volver a "Activar avisos". 3. Usar Chrome o Firefox en Android/escritorio.

<a id="cx-4"></a>
### CX-4 · Avisos: "sin configurar", suscripción que falla o vencida
*Quién lo resuelve:* 🛠️ quien mantiene la app (y personal para reactivar)
- **Problema:** "Los avisos todavía no están configurados en este sitio.", "No pudimos registrar este dispositivo. Probá de nuevo.", o dejaron de llegar avisos a un dispositivo que andaba.
- **Causa:** (a) falta `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (se lee **en el build**) o las `VAPID_*` en Convex; (b) la suscripción no es válida: el servicio de push debe ser uno permitido (FCM, Mozilla, Apple, Windows), con claves completas — un navegador raro o una suscripción incompleta se rechaza; (c) suscripción **vencida**: el servicio push responde 404 o 410 y la app la elimina; (d) fallos de envío se reintentan hasta 3 veces y **nunca** revierten el pedido.
- **Solución:** 1. Personal: "Desactivar avisos" y "Activar avisos" ("Listo, este dispositivo ya recibe avisos."). 2. Quien mantiene: cargar las variables VAPID en cada deployment ([DV-12](#dv-12)) y **volver a compilar** si faltaba la pública. 3. Confirmar con un evento real (llamado de mesa o pedido).

---

<a id="mercado-pago"></a>
## Mercado Pago

Cada deployment (desarrollo, staging, producción) tiene sus propias credenciales y webhook. Para probar: comprador de prueba y tarjetas de prueba (ver `docs/entornos.md`).

<a id="mp-1"></a>
### MP-1 · Pago pendiente: el cliente pagó y la app no lo ve
*Quién lo resuelve:* 🛠️ quien mantiene la app (personal: esperar y avisar)
- **Problema:** al volver de Mercado Pago: "Procesando el pago… Si ya pagaste, estamos esperando la confirmación de Mercado Pago." o "Estamos esperando la confirmación de Mercado Pago…". El pedido no entra a cocina o la mesa no baja el saldo.
- **Causa:** la app **nunca** da un pago por aprobado por la URL de retorno: solo cuando el webhook llega y la app consulta el pago a la API de Mercado Pago. Si el webhook se demora, falla (401, [MP-6](#mp-6)) o Mercado Pago está lento, queda pendiente. Cada 5 minutos una tarea de conciliación reconsulta los pagos pendientes y procesa eventos fallidos (hasta 10 intentos).
- **Solución:**
  1. Esperar unos minutos; la pantalla se actualiza sola.
  2. No cobrar de nuevo. Mirar **Panel → Pagos**.
  3. Si pasan más de 10 minutos: quien mantiene la app revisa los logs de Convex y que el webhook esté configurado ([MP-6](#mp-6)).
  4. Si es de mesa y no se resuelve, el mozo puede cobrar a mano y, si después Mercado Pago confirma, queda en revisión por "pago tardío" ([MP-8](#mp-8)).

<a id="mp-2"></a>
### MP-2 · Pago rechazado
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "El pago no se aprobó. No se cobró nada: podés intentar de nuevo." (take-away: "El pago no se aprobó.").
- **Causa:** Mercado Pago lo rechazó (tarjeta, fondos, antifraude), venció o se canceló. No se cobró nada.
- **Solución:** 1. "Intentar de nuevo" con otro medio. 2. Take-away: "Pagar en el local". 3. Mesa: pagar con efectivo o tarjeta al mozo.

<a id="mp-3"></a>
### MP-3 · Rechazo `high_risk`
*Quién lo resuelve:* 🧑‍🍳 personal del bar / 🛠️ quien mantiene la app (pruebas)
- **Problema:** el cliente (o una prueba) se rechaza una y otra vez sin motivo claro.
- **Causa:** `high_risk` es el **antifraude de Mercado Pago**, no un error de la app.
- **Solución:** 1. Probar con un pedido **nuevo**, en **una cuota**, con otra tarjeta u otro medio. 2. Si es cliente real: ofrecer pagar en el local o con efectivo/tarjeta al mozo. 3. Si repite en pruebas, revisar con el comprador de prueba en Mercado Pago.

<a id="mp-4"></a>
### MP-4 · El pago online no se ofrece
*Quién lo resuelve:* 🛠️ quien mantiene la app
- **Problema:** solo aparece "Pagar al retirar" o "El pago online no está disponible por ahora. Podés pagar al retirar." / "…Pedile al mozo para pagar en la mesa."
- **Causa:** el deployment no tiene `MP_ACCESS_TOKEN` o `SITE_URL` (sin cualquiera de las dos, el pago online no se ofrece). Hoy solo desarrollo las tiene cargadas; staging y producción no ([DV-11](#dv-11)).
- **Solución:** 1. Cargar (en el deployment que corresponde): `npx convex env set MP_ACCESS_TOKEN <token>` y `npx convex env set SITE_URL <url sin / final>`. 2. Configurar el webhook ([MP-6](#mp-6)). 3. Probar con un pedido nuevo. Mientras: se cobra al retirar / en la mesa.

<a id="mp-5"></a>
### MP-5 · "Mercado Pago no responde en este momento"
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "Mercado Pago no responde en este momento." (con "Probá de nuevo en un rato" o "Podés cancelar el pago y probar de nuevo en un rato").
- **Causa:** la app no pudo crear la preferencia de pago (Mercado Pago caído, token inválido, red). El pago queda pendiente y la conciliación lo reintenta.
- **Solución:** 1. Ofrecer "Pagar en el local" o efectivo/tarjeta. 2. Reintentar en un rato ("Intentar de nuevo"). 3. Si dura horas, [MP-4](#mp-4) por token vencido o revocado.

<a id="mp-6"></a>
### MP-6 · Webhook rechazado con 401 (firma)
*Quién lo resuelve:* 🛠️ quien mantiene la app
- **Problema:** los pagos aprobados en Mercado Pago no se reflejan en la app; en los logs de Convex el webhook responde **401**; los avisos quedan registrados como "rechazado".
- **Causa:** la firma del aviso no valida: falta `MP_WEBHOOK_SECRET` (**sin ella, todo aviso se rechaza**), está mal copiada, o se **regeneró** en Mercado Pago (invalida la anterior). También: URL del webhook de otro deployment o evento mal elegido. Los avisos del evento "Pagos (legacy)" se ignoran.
- **Solución:**
  1. En Mercado Pago → Tu aplicación → Webhooks: URL `https://<deployment>.convex.site/mercadopago/webhook` con **únicamente** el evento **Order (Mercado Pago)**.
  2. Copiar la firma secreta (el ojo, **no** el botón de regenerar) y cargarla: `npx convex env set MP_WEBHOOK_SECRET <firma>` en ese deployment.
  3. Reenviar un pago de prueba. Los avisos sin firma se guardan 30 días y se purgan.
  4. Mientras tanto, la conciliación (cada 5 minutos) igual reconsulta los pagos pendientes: se recuperan solos, con demora.

<a id="mp-7"></a>
### MP-7 · Webhook repetido o tardío
*Quién lo resuelve:* 🛠️ quien mantiene la app / 👤 dueño desde el panel
- **Problema:** Mercado Pago avisa el mismo pago dos veces, o avisa mucho después.
- **Causa:** es normal: el mismo id de pago procesado dos veces no crea efectos dobles. Un aviso tardío sobre algo ya vencido, cancelado o cerrado **queda en revisión** ([MP-8](#mp-8)); un "cancelado" sobre un pago ya vencido se ignora (no hay plata en juego); un aprobado con excedente en una mesa queda en revisión como "pago tardío con excedente".
- **Solución:** nada si no aparece en revisión. Si aparece, ver [MP-8](#mp-8).

<a id="mp-8"></a>
### MP-8 · Pago aprobado en "revisión" (qué significa cada uno)
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** **Panel → Pagos** muestra el pago con un título y una frase. El dueño recibe un aviso.
- **Causa:** algo no coincide entre Mercado Pago y el pedido.
- **Solución:** hacer lo de la tabla y luego "Marcar como solucionado" con motivo ([PA-22](#pa-22)).

| Título en pantalla | Qué pasó | Qué hacer |
| --- | --- | --- |
| Monto inválido | Mercado Pago informó un monto inválido | Revisarlo en Mercado Pago |
| Moneda distinta | Cobró en una moneda que no es pesos | Revisar el cobro en Mercado Pago |
| Monto distinto | Cobró un monto distinto al del pedido | Revisar la diferencia y devolver lo que sobre |
| Devuelto fuera de la app | Se devolvió desde Mercado Pago y no desde la app | Revisar que el pedido esté bien |
| Estado desconocido | Informó un estado que la app no conoce | Revisar el pago en Mercado Pago |
| Estado que no corresponde | Estado que no corresponde a este pago | Revisarlo en Mercado Pago |
| Pago duplicado | Cobró dos veces el pedido | Devolver el pago repetido |
| Cobro tardío | Cobró un pago ya vencido o cancelado | Devolver el cobro si el pedido no sale |
| Segundo cobro | Cobró otro pago para el mismo intento | Devolver el que sobre |
| Pedido cancelado | Cobró un pedido que ya estaba cancelado | Devolver el pago |
| Pedido a pagar al retirar | Se cobró online un pedido que se paga al retirar | Devolver el pago |
| Pago en revisión (genérico) | "Hay algo raro con este pago en Mercado Pago." | Revisarlo en Mercado Pago |

<a id="mp-9"></a>
### MP-9 · Devolución que no se concreta
*Quién lo resuelve:* 👤 dueño desde el panel → 🛠️ quien mantiene la app
- **Problema:** una devolución queda "Pendiente" mucho tiempo, o aparece "Rechazada", o un pedido rechazado quedó con el pago **en revisión**.
- **Causa:** la devolución de Mercado Pago es "Pendiente" hasta que la API la confirma. Un rechazo definitivo (error 4xx) la pasa a "Rechazada" y **libera el monto**; un corte de red, error 5xx o falta de token la deja pendiente y la conciliación la reintenta cada 5 minutos (hasta 10 intentos). Si Mercado Pago no pudo devolver el total de un pedido rechazado, el pago queda **en revisión** (auditoría `payments.revision`).
- **Solución:** 1. Esperar unos minutos y mirar el estado en **Panel → Pagos**. 2. "Rechazada": revisar en Mercado Pago por qué y, si hace falta, devolver desde el panel de Mercado Pago y marcar la revisión como solucionada con el motivo. 3. "Pendiente" eterna: quien mantiene la app revisa `MP_ACCESS_TOKEN` ([MP-4](#mp-4)) y los logs. 4. Una devolución hecha **directamente en Mercado Pago** no siempre se refleja: revisar la marca "Devuelto fuera de la app".

<a id="mp-10"></a>
### MP-10 · El pago de la mesa venció
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** "El tiempo para pagar terminó. Cancelá el pago para liberar el monto y empezá de nuevo."
- **Causa:** un pago de mesa vence a los 15 minutos (take-away y viandas, 30). Antes de liberar el monto, la app consulta a Mercado Pago (si ya cobró, lo aprueba).
- **Solución:** "Cancelar pago" y volver a empezar; o cobrar con efectivo/tarjeta.

---

<a id="quien-mantiene-la-app"></a>
## Quien mantiene la app

Todas las entradas de esta sección son 🛠️ **quien mantiene la app**. Las variables se cargan en `.env.local`, en Netlify o en `npx convex env set`; **nunca** se pegan valores en chats ni documentos.

<a id="dv-1"></a>
### DV-1 · `dev`, `build` o `start` fallan con "Configuración inválida"
- **Problema:** la terminal muestra `Configuración inválida:` y una lista con el nombre de la variable, por ejemplo `BAR_ID: falta la variable. Bares disponibles: …`.
- **Causa:** `lib/env.ts` valida las variables al arrancar (desde `next.config.ts`) y frena si falta o es inválida. Nunca imprime valores.
- **Solución:** 1. Leer qué variable nombra. 2. Cargarla en `.env.local` (o en Netlify). 3. Volver a correr. Plantilla: `.env.example`; referencia completa: `docs/entornos.md`.

<a id="dv-2"></a>
### DV-2 · `BAR_ID` inexistente
- **Problema:** `BAR_ID: no existe el bar "x" (no hay carpeta bars/x/ registrada en bars/index.ts). Bares disponibles: …`
- **Causa:** el valor no corresponde a un bar registrado.
- **Solución:** usar un valor de la lista ("la-cautiva") o crear y registrar la carpeta del bar (`bars/<id>/` + `bars/index.ts`). En CI hay un build con `BAR_ID` inexistente que **debe** fallar (es una prueba).

<a id="dv-3"></a>
### DV-3 · `NEXT_PUBLIC_CONVEX_URL` o `APP_ENV` inválidas
- **Problema:** `NEXT_PUBLIC_CONVEX_URL: falta la variable`, `… no es una URL http(s) válida` o `APP_ENV: debe ser development, staging o production`.
- **Causa:** variable ausente, vacía o con formato incorrecto.
- **Solución:** `npx convex dev` escribe la URL en `.env.local`; o copiarla del dashboard de Convex. `APP_ENV` es opcional (por defecto `development`).

<a id="dv-4"></a>
### DV-4 · `typecheck` o build local sin variables
- **Problema:** `npm run typecheck` falla.
- **Causa:** necesita `BAR_ID` y `NEXT_PUBLIC_CONVEX_URL`.
- **Solución:** cargarlas en `.env.local` y repetir.

<a id="dv-5"></a>
### DV-5 · Staging o producción piden claves de Clerk
- **Problema:** `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: obligatoria en staging` (o `CLERK_SECRET_KEY: obligatoria en production`), o la pantalla dice "El ingreso no está habilitado en este entorno."
- **Causa:** en `staging` y `production` las dos claves son obligatorias; en desarrollo, sin clave, Clerk usa modo keyless.
- **Solución:** cargar ambas en Netlify (en el contexto que corresponda) o en el Environment de GitHub para CI. Producción usa la instancia de producción de Clerk (`pk_live`/`sk_live`) y staging la de desarrollo.

<a id="dv-6"></a>
### DV-6 · `CLERK_JWT_ISSUER_DOMAIN` y el push de Convex
- **Problema:** `npx convex dev` o `deploy` rechaza el push de `convex/auth.config.ts`, o el personal queda en "Te estamos llevando a tu sección…" ([AC-2](#ac-2)).
- **Causa:** `CLERK_JWT_ISSUER_DOMAIN` no está cargada en **ese** deployment de Convex (se carga por deployment) o no coincide con la instancia de Clerk / falta la integración de Convex en Clerk (template JWT "convex").
- **Solución:** 1. En Clerk activar la integración con Convex. 2. `npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<instancia>.clerk.accounts.dev` (en cada deployment). 3. Repetir el push.

<a id="dv-7"></a>
### DV-7 · El deploy de Netlify falla por `CONVEX_DEPLOY_KEY`
- **Problema:** el build de Netlify falla antes de compilar Next.
- **Causa:** `netlify.toml` corre `npx convex deploy --cmd 'npm run build'`: sin `CONVEX_DEPLOY_KEY` no puede publicar las funciones.
- **Solución:** generar la clave en Convex (Settings → Deploy keys) del deployment correspondiente y cargarla en Netlify (Site configuration → Environment variables) como variable secreta, con un valor por contexto: la de producción en **Production**, la de staging en **Branch deploys** (rama `staging`). Los Deploy Previews no la usan. Redeployar.
- **Síntoma (branch deploy de `staging`):** `✖ Detected a non-production build environment and "CONVEX_DEPLOY_KEY" for a production Convex deployment.`
  - **Causa:** staging es el deployment de Production del proyecto de Convex `cautivapp-staging`, así que su clave es de producción, y Convex la rechaza fuera del contexto Production de Netlify.
  - **Solución:** el contexto `[context.branch-deploy]` de `netlify.toml` debe correr `npx convex deploy --check-build-environment disable --cmd 'npm run build'`. No quitar la verificación del build de Production.
- **Síntoma (branch deploy de `staging`):** `✖ La CONVEX_DEPLOY_KEY del branch deploy apunta al deployment de PRODUCCIÓN (...)`
  - **Causa:** la guardia `scripts/check-staging-deploy-key.mjs` (reemplaza la verificación de Convex desactivada) detectó que la clave cargada en Branch deploys es la del deployment real de producción (`CONVEX_PRODUCTION_DEPLOYMENT` en `netlify.toml`). El build se corta antes de publicar nada.
  - **Solución:** cargar en Netlify, contexto **Branch deploys**, la DEPLOY KEY del proyecto de Convex `cautivapp-staging` (no la de producción) y redeployar.

<a id="dv-8"></a>
### DV-8 · Convex caído, o la app llama funciones que no existen
- **Problema:** muchas pantallas fallan juntas ("No pudimos traer la carta…", "No pudimos cargar la cola…", "Se nos quemó el locro") con internet bien; o una función nueva falla en producción. No hay un mensaje propio para este caso.
- **Causa:** Convex con incidentes, o el front quedó publicado **sin** las funciones nuevas (deploy a medias, funciones sin publicar).
- **Solución:**
  1. Mirar el estado de Convex y el dashboard del deployment (Logs).
  2. Desarrollo: `npx convex dev --once` publica las funciones al deployment de desarrollo.
  3. Staging/producción: `npx convex deploy` (con la `CONVEX_DEPLOY_KEY` del deployment correcto; **verificar el destino antes**), o redeployar desde Netlify ([DV-7](#dv-7)).
  4. Verificar que la versión del front y las funciones sean la misma.

<a id="dv-9"></a>
### DV-9 · Los crons no corren
- **Problema:** pedidos viejos no pasan a "Para revisar"; pagos pendientes no se concilian.
- **Causa:** hay dos crons (`convex/crons.ts`): "take away marcar revision" cada 15 minutos y "conciliacion" cada 5. Si no se publicaron las funciones o el deployment tiene problemas, no corren.
- **Solución:** 1. Publicar funciones ([DV-8](#dv-8)). 2. En el dashboard de Convex, mirar Crons y Logs. 3. Mientras, el dueño resuelve a mano en Panel → Pagos.

<a id="dv-10"></a>
### DV-10 · E2E o CI fallando
- **Problema:** `npm run test:e2e` falla localmente o el CI se pone rojo.
- **Causa:** primera ejecución sin el navegador de Playwright; Node distinto de 24; faltan `BAR_ID`/`NEXT_PUBLIC_CONVEX_URL`; en `staging`/`main`, el job que compila con las variables del Environment de GitHub **falla a propósito** hasta cargarlas (`BAR_ID`, `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` como variables; `CLERK_SECRET_KEY` como secreto).
- **Solución:** 1. `npx playwright install chromium` la primera vez. 2. Usar Node 24. 3. Cargar las variables del Environment. 4. El paso de build con `BAR_ID` inexistente **debe** fallar: es parte del CI.

<a id="dv-11"></a>
### DV-11 · Mercado Pago sin cargar en staging o producción
- **Problema:** el pago online no aparece o falla en esos entornos ([MP-4](#mp-4)).
- **Causa:** según `docs/entornos.md`, Mercado Pago está cargado solo en desarrollo (credenciales de prueba). Staging y producción necesitan `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `SITE_URL` y la URL de producción del webhook, con la cuenta del dueño.
- **Solución:** ver [MP-4](#mp-4) y [MP-6](#mp-6); usar credenciales de prueba en desarrollo y staging, productivas en producción.

<a id="dv-12"></a>
### DV-12 · Variables de avisos push
- **Problema:** [CX-4](#cx-4).
- **Causa:** faltan `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (en Convex) o `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (en Next, leída en el build).
- **Solución:** generar el par una vez por deployment (`npx web-push generate-vapid-keys`), cargar las tres en Convex con `npx convex env set`, cargar la pública también como `NEXT_PUBLIC_VAPID_PUBLIC_KEY` y **recompilar**.

<a id="dv-13"></a>
### DV-13 · Primer dueño (bootstrap)
- **Problema:** nadie puede entrar al panel en un deployment nuevo; o el comando responde con error.
- **Causa:** todavía no hay un dueño. El alta es solo por CLI y falla si ya existe un dueño activo o invitado.
- **Solución:** `npx convex run bootstrap:bootstrapOwner '{"email":"..."}'` (el email del dueño). Siembra roles y sectores (cocina, parrilla, barra) y deja la invitación; el dueño ingresa con ese email verificado ([AC-4](#ac-4)).

<a id="dv-14"></a>
### DV-14 · Cambiar el tiempo de "Demorado"
- **Problema:** hay que cambiar los 20 minutos de demora de cocina.
- **Causa:** no hay pantalla de configuración: el valor es `configuracion.demoraMinutos` (entero positivo; por defecto 20).
- **Solución:** editar ese campo en la fila de configuración de Convex (dashboard) y recargar cocina.

---

<a id="problemas-conocidos-abiertos"></a>
## Problemas conocidos todavía abiertos

Detectados en la recorrida del navegador de `blindaje-qa` (`odd/tasks/blindaje-qa.md`, L8). No están corregidos; cada uno tiene un workaround.

<a id="ab-1"></a>
### AB-1 · (B2) Error viejo que queda en Salón
*Quién lo resuelve:* 👤 dueño desde el panel · *Gravedad:* baja
- **Problema:** en **Panel → Salón** queda un mensaje de error del servidor al lado de un error de validación nuevo.
- **Causa:** la pantalla no borra el error anterior al mostrar uno nuevo.
- **Solución:** 1. Ignorar el mensaje viejo y corregir el dato nuevo. 2. Recargar la página para limpiar. 3. Guardar con datos válidos.

<a id="ab-2"></a>
### AB-2 · (B3) Mesas abiertas por días e ítems "Demorado" para siempre
*Quién lo resuelve:* 🧑‍🍳 personal del bar
- **Problema:** una mesa figura "Abierta hace 119 h" y sus ítems están "Demorado" en cocina durante días.
- **Causa:** no hay manejo de sesiones olvidadas: una mesa abierta no se cierra sola y el cronómetro "Demorado" sigue contando. Es una decisión pendiente del dueño.
- **Solución:** 1. Al cierre de cada turno, revisar **Mis mesas** y cerrar toda mesa que ya no esté ocupada ([MZ-2](#mz-2), [MZ-3](#mz-3)): los ítems sin preparar se anulan y salen de la cola. 2. Si queda saldo, indicar el motivo.

<a id="ab-3"></a>
### AB-3 · (B4) Toques simultáneos en la comanda
*Quién lo resuelve:* 🧑‍🍳 personal del bar · *Gravedad:* baja
- **Problema:** en la comanda del mozo se pierde un ítem cuando dos toques entran en el mismo instante.
- **Causa:** solo ocurre si los toques caen en la misma tarea de JavaScript (con 30 ms de diferencia anda bien).
- **Solución:** tocar una vez por ítem y **revisar la comanda antes de "Enviar a cocina (N)"**. Después de enviar, confirmar en "Ítems de la mesa". El envío en sí es idempotente.

<a id="ab-4"></a>
### AB-4 · (B5) Productos sin sector caen en barra
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** platos de cocina se ven en la pantalla de barra.
- **Causa:** regla `SECTOR_POR_DEFECTO` ([CB-2](#cb-2)); es una decisión pendiente (avisar en la carta o cambiar el default).
- **Solución:** asignar el sector a cada plato en **Panel → Carta** ("Se prepara en"); revisar los que dicen "Sin sector".

<a id="ab-5"></a>
### AB-5 · (B6) Permisos de funciones que no existen
*Quién lo resuelve:* 👤 dueño desde el panel
- **Problema:** en **Roles** hay permisos como "Canjear cupones", "Abrir la caja" o "Cerrar la caja", y en el menú del panel "Caja" no está habilitada.
- **Causa:** el catálogo de permisos incluye funciones **todavía no construidas** (cupones, caja, y otras como Puntos, Clientes, Stock, Reportes, Configuración sin pantalla).
- **Solución:** no asignarlos: no hacen nada. No dan acceso a ninguna pantalla real.
