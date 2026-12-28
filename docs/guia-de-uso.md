# Guía de uso

Guía para usar La Cautiva paso a paso: qué toca el comensal, qué toca el mozo, la cocina y el dueño en cada situación. Cada entrada tiene partes fijas: **Para qué** (una línea), **Antes de empezar** (permisos y condiciones, si hay), **Pasos** (numerados, con los nombres de botones y secciones tal cual los muestra la app), **Qué vas a ver** (el resultado, con el texto de la pantalla) y **Si algo falla** (a qué entrada de [Solución de problemas](solucion-de-problemas.md) ir). Los textos entre comillas están copiados de la app.

## Cómo usar esta guía

1. Mirá el **Recorrido de un servicio** para tener el panorama de una noche típica.
2. Buscá en el índice tu rol (comensal, mozo, cocina, panel…) y la tarea.
3. Fijate en la línea *Quién lo hace*: si la tarea es de otro rol, pasale el dato a quien corresponde.
4. Seguí los pasos en orden. Los botones y títulos van entre comillas y en negrita; los caminos de menú van con flechas, por ejemplo **Panel → Salón → "Imprimir hoja de QR"**.
5. Si la pantalla muestra un mensaje que no está en **Qué vas a ver**, andá a **Si algo falla**: el manual de [Solución de problemas](solucion-de-problemas.md) tiene el mensaje exacto con su causa y su solución.
6. Para ver qué se hizo antes (quién cobró, quién anuló, quién cambió un precio), el dueño mira **Panel → Auditoría** ([GU-PA-21](#gu-pa-21)).

**Quién lo hace**

| Etiqueta | Quién es |
| --- | --- |
| 🙋 **Comensal** | Quien está en el bar o pide desde su celular, sin ser personal |
| 🧑‍🍳 **Personal del bar** | Mozo, cocina, barra: lo hace desde su pantalla |
| 👤 **Dueño desde el panel** | Quien tiene los permisos de gestión en `/panel` |
| 🛠️ **Quien mantiene la app** | Quien accede a Netlify, Convex, Clerk y Mercado Pago (variables, deploys) |

## Recorrido de un servicio

Una noche típica, de punta a punta. Cada paso apunta a la entrada que lo explica.

1. **Antes de abrir.** El dueño revisa que la carta esté al día y marca lo que no hay ([GU-PA-3](#gu-pa-3)), carga el menú de viandas si corresponde ([GU-PA-14](#gu-pa-14)) y confirma que el take away esté activo ([GU-PA-9](#gu-pa-9)). El mozo entra a **Mis mesas** y activa el sonido de llamados ([GU-MZ-1](#gu-mz-1)); la cocina entra a **Cocina** ([GU-CB-1](#gu-cb-1)).
2. **Llega una mesa.** El mozo la abre con la cantidad de comensales ([GU-MZ-2](#gu-mz-2)). Cada comensal escanea el QR de la mesa y toca "Pedir ingreso a la mesa N" ([GU-CO-1](#gu-co-1)); el mozo lo acepta ([GU-MZ-3](#gu-mz-3)).
3. **Piden.** Los comensales miran la carta ([GU-CO-4](#gu-co-4)) y le dicen el pedido al mozo, que lo carga a nombre de quien corresponda ([GU-MZ-4](#gu-mz-4)). Cada uno marca qué es suyo en "Dividir por persona" ([GU-CO-5](#gu-co-5)). Si necesitan algo, tocan "Llamar al mozo" ([GU-CO-7](#gu-co-7)) y el mozo contesta "Voy" ([GU-MZ-14](#gu-mz-14)).
4. **Preparan.** La cocina y la barra ven la comanda y marcan "Empezar" y "Listo" ([GU-CB-2](#gu-cb-2)). El mozo ve el pedido en "Listos para entregar" y lo entrega ([GU-MZ-15](#gu-mz-15)).
5. **Piden la cuenta.** Los comensales ven "La cuenta" en **Mi mesa** ([GU-CO-2](#gu-co-2)) y pagan lo suyo con Mercado Pago, efectivo o tarjeta ([GU-CO-8](#gu-co-8) a [GU-CO-13](#gu-co-13)). Con efectivo o tarjeta, el mozo cobra en la mesa ([GU-MZ-11](#gu-mz-11)); también puede cobrar él mismo ([GU-MZ-10](#gu-mz-10)) o aplicar un descuento autorizado ([GU-MZ-8](#gu-mz-8)).
6. **Se cierra la mesa.** Con la mesa pagada, el mozo toca "Cerrar la mesa" ([GU-MZ-13](#gu-mz-13)).
7. **En paralelo.** Entran pedidos de take away que el dueño o el encargado acepta y entrega ([GU-PA-8](#gu-pa-8)); se confirman reservas para otras noches ([GU-PA-10](#gu-pa-10)); y se entregan viandas ([GU-PA-13](#gu-pa-13)).
8. **Después de cerrar.** El dueño revisa los pagos y las devoluciones ([GU-PA-17](#gu-pa-17), [GU-PA-18](#gu-pa-18)), los descuentos por aprobar ([GU-PA-16](#gu-pa-16)) y la Auditoría ([GU-PA-21](#gu-pa-21)). El mozo se asegura de no dejar mesas abiertas en **Mis mesas**.

## Índice

**Comensal** — [QR y mesa](#gu-comensal-qr-y-mesa) · [Carta](#gu-comensal-carta) · [Pedir y quién pidió qué](#gu-comensal-pedir) · [Llamar al mozo](#gu-comensal-llamar-al-mozo) · [Pagar en la mesa](#gu-comensal-pagar-en-la-mesa) · [Reservas](#gu-comensal-reservas) · [Take-away](#gu-comensal-take-away) · [Viandas](#gu-comensal-viandas) · [Perfil](#gu-comensal-perfil) · [Quejas y reseñas](#gu-comensal-opiniones)

**Mozo** — [Mesas y comandas](#gu-mozo-mesas-y-comandas) · [Cuenta, descuentos y cobros](#gu-mozo-cuenta-descuentos-y-cobros) · [Llamados y listos para entregar](#gu-mozo-llamados-y-listos)

**Cocina y barra** — [Cola de trabajo](#gu-cocina-y-barra)

**Panel (dueño)** — [Cómo moverse](#gu-panel-moverse) · [Carta](#gu-panel-carta) · [Salón y QR](#gu-panel-salon-y-qr) · [Take-away](#gu-panel-take-away) · [Reservas](#gu-panel-reservas) · [Viandas](#gu-panel-viandas) · [Promos y descuentos](#gu-panel-promos-y-descuentos) · [Pagos](#gu-panel-pagos) · [Usuarios y roles](#gu-panel-usuarios-y-roles) · [Auditoría](#gu-panel-auditoria) · [Quejas y reseñas](#gu-panel-opiniones)

**Acceso y sesión** — [Ingresar, salir y a dónde te lleva la app](#gu-acceso-y-sesion)

**App instalada y avisos** — [Sin conexión, app instalada y avisos](#gu-conexion)

**Quien mantiene la app** — [Entornos y variables](#gu-quien-mantiene-la-app)

**Glosario** — [Palabras del bar y de la app](#gu-glosario)

---

<a id="gu-comensal-qr-y-mesa"></a>
## Comensal · QR y mesa

Cada mesa tiene un QR. El comensal lo escanea y **pide ingreso**; el mozo lo habilita desde **Mis mesas**. No hay código que escribir.

<a id="gu-co-1"></a>
### GU-CO-1 · Entrar a la mesa con el QR
*Quién lo hace:* 🙋 comensal (y 🧑‍🍳 mozo, que lo habilita: [GU-MZ-3](#gu-mz-3))
- **Para qué:** ver la cuenta de tu mesa, llamar al mozo y pagar desde tu celular.
- **Antes de empezar:** el mozo tiene que haber abierto la mesa ([GU-MZ-2](#gu-mz-2)). Con la mesa sin abrir, el QR te muestra solo la carta.
- **Pasos:**
  1. Escaneá el QR de tu mesa con la cámara del celular, con el QR entero dentro del cuadro.
  2. Se abre **"Mesa N"** con el texto "Para ver tu mesa, pedile ingreso al mozo."
  3. Tocá **"Pedir ingreso a la mesa N"**. Escanear no pide el ingreso solo: lo pedís vos con este botón.
  4. Esperá que el mozo te acepte. Si querés, avisale: "Avisale al mozo que estás en la mesa N".
- **Qué vas a ver:** mientras esperás, "Esperando que el mozo te habilite". Cuando el mozo acepta, la app te lleva sola a **Mi mesa** ([GU-CO-2](#gu-co-2)). Si el pedido no prospera ves "El mozo no habilitó el ingreso", "El pedido venció" o "Tu acceso a la mesa terminó": escaneá de nuevo y pedí ingreso otra vez.
- **Reglas que conviene saber:**
  - Un pedido de ingreso sin respuesta **vence a los 10 minutos**.
  - Un celular guarda **un solo acceso**: escanear otra mesa reemplaza al anterior.
  - Una mesa admite hasta 10 pedidos de ingreso pendientes a la vez.
  - Cuando el mozo cierra la mesa, todos los accesos terminan.
- **Si algo falla:** [CO-1](solucion-de-problemas.md#co-1) (Mesa no encontrada), [CO-2](solucion-de-problemas.md#co-2) (el QR muestra la carta), [CO-3](solucion-de-problemas.md#co-3) (esperando), [CO-4](solucion-de-problemas.md#co-4) (rechazado o vencido), [CO-5](solucion-de-problemas.md#co-5) (muchos pedidos de ingreso).

<a id="gu-co-2"></a>
### GU-CO-2 · Mi mesa: qué muestra la pantalla
*Quién lo hace:* 🙋 comensal
- **Para qué:** tener en un solo lugar tu mesa, tus pedidos, la cuenta, el llamado al mozo y el pago.
- **Antes de empezar:** tener el ingreso aceptado ([GU-CO-1](#gu-co-1)).
- **Pasos:**
  1. Tocá **"Mi mesa"** en la barra de abajo (Hoy · Carta · Mi mesa · Take away · Reservar · Mi cuenta).
  2. Arriba, siempre a la vista, están el título "Mesa N" con el sector y la cantidad de comensales, y el botón **"Llamar al mozo"** ([GU-CO-7](#gu-co-7)). Debajo, el desplegable **"Dividir por persona"** ([GU-CO-3](#gu-co-3), [GU-CO-5](#gu-co-5)), el de **"Recibos"** (solo si hay alguno) y **"La cuenta"**.
  3. **"Falta pagar"** y el botón **"Pagar"** quedan siempre fijos abajo ([GU-CO-8](#gu-co-8)).
- **Qué vas a ver:** en **"La cuenta"**, cada ítem con su cantidad y su precio, y al pie el "Total". Si hay descuentos o pagos, las líneas son "Consumo", "Descuentos" (si hay; cada promo aplicada con su propia línea, por ejemplo "Promo 2x1 −$ 14.000" o "Promo {nombre} −{monto}"), "Pagado", "En proceso" (si hay un pago en curso) y "Falta pagar" (o "A favor"). Con nombres cargados, cada persona es un renglón que se despliega (ver [GU-CO-5](#gu-co-5)); el tuyo ya viene abierto. La cuenta es solo de lectura y nunca muestra quién pagó. Si todavía no hay nada: "Todavía no hay nada en la cuenta." y el botón **"Ver la carta"**.
- **Sin mesa:** si no escaneaste ningún QR, **Mi mesa** dice "Todavía no estás en una mesa" y "Cuando escanees el código de tu mesa, la vas a ver acá." Si el acceso terminó: "Tu acceso a la mesa terminó, escaneá el QR de nuevo".
- **Si algo falla:** [CO-4](solucion-de-problemas.md#co-4), [AC-6](solucion-de-problemas.md#ac-6) (la mesa no aparece en otro navegador).

<a id="gu-co-3"></a>
### GU-CO-3 · Poner nombres a la mesa y elegir "Soy …"
*Quién lo hace:* 🙋 comensal
- **Para qué:** que la cuenta se pueda ver por persona y cada uno pague solo lo suyo.
- **Antes de empezar:** estar en **Mi mesa**. La cantidad de nombres no puede superar la cantidad de comensales que cargó el mozo.
- **Pasos:**
  1. En **Mi mesa**, abrí **"Dividir por persona"** ("Poné los nombres y cada uno paga lo suyo").
  2. Escribí tu nombre en **"¿Cómo te llamás?"** (hasta 30 caracteres) y tocá **"Agregar"**. El primer nombre que agregás desde tu celular queda como tuyo.
  3. Para sumar a otra persona, tocá **"+ Agregar a otra persona"**, escribí su nombre y tocá **"Agregar"**.
  4. Para elegir quién sos en este celular, tocá tu nombre en **"¿Quién sos?"**. Tocarlo de nuevo lo saca.
- **Qué vas a ver:** el nombre nuevo aparece como opción en **"Quién pidió cada cosa"** y, cuando tiene ítems, en **"La cuenta"**. Elegir quién sos solo te ahorra toques en este teléfono: no es una identidad.
- **Reglas:** nombres únicos en la mesa, de hasta 30 caracteres visibles (un emoji cuenta 1), y no más nombres que comensales (máximo 30 personas por mesa). Si hacen falta más nombres, pedile al mozo que suba la cantidad de comensales ([GU-MZ-6](#gu-mz-6)).
- **Si algo falla:** [CO-17](solucion-de-problemas.md#co-17), [CO-34](solucion-de-problemas.md#co-34).

---

<a id="gu-comensal-carta"></a>
## Comensal · Carta

<a id="gu-co-4"></a>
### GU-CO-4 · Mirar la carta, las promos y la vianda del día
*Quién lo hace:* 🙋 comensal
- **Para qué:** ver qué hay, con sus precios, sin crear cuenta.
- **Pasos:**
  1. Abrí la app (o escaneá el QR general de la carta): **"Hoy"** muestra la **"Vianda del día"**, las **"Promos"** vigentes y el botón **"Ver la carta"**.
  2. Tocá **"Ver la carta"** o **"Carta"** en la barra de abajo. Con **"Ir a la categoría"** saltás a una categoría.
  3. Tocá un plato para ver su descripción, sus opciones ("Obligatorio", "Elegí …", "Hasta …") y el **"Total"** con lo elegido.
  4. Para volver, **"Volver a la carta"**.
- **Qué vas a ver:** los platos con su precio. Un plato que hoy no hay dice **"Agotado"** y, al abrirlo, "Hoy no hay. Volvé a mirar más tarde." En **"Hoy"**, las promos dicen cosas como "20 % off", "2x1: la 2.ª sale gratis", "de 20 a 23 h" y "solo en el salón"; si no hay: "Hoy no hay promos cargadas." Si la vianda de hoy no está cargada: "Se está calentando la olla: todavía no se cargó la vianda de hoy."
- **Ojo:** la carta del QR es **solo de consulta**: desde ahí no se pide. Para pedir en la mesa, hablá con el mozo ([GU-CO-6](#gu-co-6)); para llevar, usá **Take away** ([GU-CO-17](#gu-co-17)).
- **Si algo falla:** [CO-6](solucion-de-problemas.md#co-6) (carta vacía), [CO-7](solucion-de-problemas.md#co-7) (sin conexión), [CO-8](solucion-de-problemas.md#co-8) (plato agotado o inexistente).

---

<a id="gu-comensal-pedir"></a>
## Comensal · Pedir y quién pidió qué

<a id="gu-co-5"></a>
### GU-CO-5 · Marcar quién pidió cada cosa
*Quién lo hace:* 🙋 comensal
- **Para qué:** que cada ítem quede a nombre de quien lo pidió (o repartido entre varios), así cada uno paga lo suyo.
- **Antes de empezar:** que el mozo ya haya cargado pedidos y que haya nombres en la mesa ([GU-CO-3](#gu-co-3)).
- **Pasos:**
  1. En **Mi mesa → "Dividir por persona"**, buscá el ítem en **"Quién pidió cada cosa"**, por ejemplo "1 × Gaseosa", y tocalo.
  2. Se abren sus botones: uno por cada nombre y **"De todos"**. Tocá el nombre de quien lo pidió.
  3. Si lo pidieron varios, tocá todos los nombres: el ítem se reparte **en partes iguales entre ellos**. Tocar de nuevo un nombre lo saca.
  4. Si es de la mesa entera, dejá **"De todos"**: se reparte en partes iguales entre todos los nombres de la mesa.
- **Qué vas a ver:** al lado del ítem, "· pidió Ana" cuando el mozo lo cargó a nombre de alguien (queda aunque después lo reasignes). Abajo, **"La cuenta"** se agrupa por persona: cada una muestra su total y, al abrirla, sus ítems; si ya se pagó algo, también "Falta $X" o "Al día". Los ítems "De todos" no se repiten en cada persona: aparecen una sola vez en el grupo **"De todos"** ("Se reparte en partes iguales entre todos los nombres de la mesa."). Una persona sin ítems propios no tiene tarjeta; su parte compartida igual cuenta.
- **Reglas:**
  - Un ítem que ya tiene un pago, entero o en parte, o un pago en curso, **queda bloqueado**: se ve "Ya tiene un pago: no se puede cambiar de quién es." y se muestra a nombre de quién quedó.
  - Si otra persona cambió el mismo ítem a la vez, la app avisa "Alguien cambió de quién es este ítem; revisalo." y muestra los botones como quedaron.
  - Sin nombres cargados, solo se ve el campo para agregar el primero. Con todos los ítems pagados, el desplegable no aparece. Sin pedidos: "Todavía no hay nada pedido."
- **Si algo falla:** [CO-17](solucion-de-problemas.md#co-17), [MZ-14](solucion-de-problemas.md#mz-14).

<a id="gu-co-6"></a>
### GU-CO-6 · Hacer un pedido en la mesa
*Quién lo hace:* 🙋 comensal (y 🧑‍🍳 mozo, que lo carga: [GU-MZ-4](#gu-mz-4))
- **Para qué:** pedir comida y bebida estando sentado en el bar.
- **Antes de empezar:** tener la mesa abierta ([GU-CO-1](#gu-co-1)).
- **Pasos:**
  1. Mirá la carta ([GU-CO-4](#gu-co-4)) y decile el pedido al mozo; o tocá **"Llamar al mozo"** → **"Quiero pedir"** ([GU-CO-7](#gu-co-7)).
  2. El mozo carga el pedido, a nombre de quien corresponda.
  3. Entrá a **Mi mesa → "Dividir por persona"** y marcá quién pidió cada cosa si hace falta ([GU-CO-5](#gu-co-5)).
- **Qué vas a ver:** los ítems en **"La cuenta"**. El pedido desde el celular de la mesa todavía no existe: el pedido de mesa lo carga el mozo. Si entrás a la pestaña de pedir sin mesa, ves "Todavía no se toman pedidos" y "Muy pronto vas a poder pedir desde acá. ¡Marche!".
- **Si algo falla:** [CO-9](solucion-de-problemas.md#co-9).

---

<a id="gu-comensal-llamar-al-mozo"></a>
## Comensal · Llamar al mozo

<a id="gu-co-7"></a>
### GU-CO-7 · Llamar al mozo
*Quién lo hace:* 🙋 comensal
- **Para qué:** pedirle algo al mozo sin levantar la mano.
- **Antes de empezar:** tener el acceso a la mesa ([GU-CO-1](#gu-co-1)).
- **Pasos:**
  1. En **Mi mesa**, tocá **"Llamar al mozo"** y elegí el motivo: **"Pedir la cuenta"**, **"Quiero pedir"**, **"Necesito algo"** u **"Otro"**.
  2. Con **"Otro"**, escribí **"¿Qué necesitás?"** (de 1 a 80 caracteres) y tocá **"Avisar al mozo"**.
  3. Para retirar el llamado, tocá **"Cancelar"** al lado de él, debajo del título de la mesa.
- **Qué vas a ver:** el llamado con su estado: **"Avisamos al mozo"**; cuando el mozo toca "Voy", **"El mozo va para tu mesa"** (se sigue viendo 2 minutos); si lo cancelás, "Cancelado".
- **Reglas:** 1 llamado cada **30 segundos por dispositivo**; solo un llamado activo por mesa y motivo; el texto solo va en "Otro".
- **Si algo falla:** [CO-10](solucion-de-problemas.md#co-10), [MZ-18](solucion-de-problemas.md#mz-18) (el mozo no se enteró).

---

<a id="gu-comensal-pagar-en-la-mesa"></a>
## Comensal · Pagar en la mesa

El comensal elige **cómo** pagar (todo, partes iguales, un monto, lo de una persona o ítems y fracciones), una **propina** opcional y el **medio**: Mercado Pago, efectivo o tarjeta. Con efectivo o tarjeta, "avisamos al mozo: viene a la mesa a cobrarte". El monto exacto lo calcula siempre el servidor.

<a id="gu-co-8"></a>
### GU-CO-8 · Pagar todo lo que falta
*Quién lo hace:* 🙋 comensal
- **Para qué:** saldar la cuenta de la mesa de una sola vez.
- **Antes de empezar:** que la cuenta tenga saldo. Si no: "Todavía no hay nada para pagar en la mesa." (o, ya saldada, "La mesa está pagada. ¡Gracias! El mozo la cierra cuando se vayan.").
- **Pasos:**
  1. En **Mi mesa**, abajo, mirás **"Falta pagar"** y tocás **"Pagar"**.
  2. En **"¿Qué querés pagar?"** elegí **"Todo lo que falta"** y tocá **"Continuar"**. Las formas menos usadas están en **"Más opciones"**.
  3. En **"¿Con qué pagás?"** elegí el medio y la propina ([GU-CO-13](#gu-co-13)).
  4. Revisá el resumen (lo que pagás, **"Propina"** si hay, y **"Total a pagar"**) y confirmá con el botón: **"Pagar $X con Mercado Pago"**, o **"Pedir al mozo cobrar $X en efectivo"** / **"…en tarjeta"**.
- **Qué vas a ver:** con Mercado Pago, "Preparando el pago…" y "Te llevamos a Mercado Pago…"; al volver, "Estamos esperando la confirmación de Mercado Pago…" y, aprobado, "¡Pago aprobado! Pagaste $X. Gracias." Con efectivo o tarjeta, "El mozo ya viene a cobrarte" ([GU-CO-13](#gu-co-13)).
- **Reglas:** un pago con Mercado Pago de la mesa **vence a los 15 minutos**. Si el saldo cambió mientras elegías: "El saldo cambió mientras elegías: ahora el monto es $X. Confirmalo para pagar." y se confirma de nuevo con **"Confirmar y pagar $X"** (no se cobró nada antes).
- **Si algo falla:** [CO-11](solucion-de-problemas.md#co-11), [CO-12](solucion-de-problemas.md#co-12), [CO-13](solucion-de-problemas.md#co-13), [CO-19](solucion-de-problemas.md#co-19).

<a id="gu-co-9"></a>
### GU-CO-9 · Pagar en partes iguales
*Quién lo hace:* 🙋 comensal
- **Para qué:** dividir la cuenta entre N personas y que cada una pague una parte.
- **Antes de empezar:** la mesa tiene que tener 2 o más comensales cargados (la cantidad la fija el mozo).
- **Pasos:**
  1. **Mi mesa → "Pagar"** y elegí **"Partes iguales"**.
  2. En **"¿Entre cuántos pagan?"** escribí de 2 a la cantidad de comensales y tocá **"Dividir entre N"**. La división queda fija para toda la mesa.
  3. Dice "Pagás una parte": tocá **"Continuar"**, elegí medio y propina y confirmá.
  4. Cada persona repite el paso 3 con su celular hasta completar las partes.
- **Qué vas a ver:** "La mesa está dividida en N." y "Faltan X de N". Cuando alguien ya empezó a pagar, **"Cambiar la división"** deja de funcionar: "Ya se empezó a pagar por partes: la división no se puede cambiar." Si ya están todas pagadas o en curso: "Ya se pagaron, o están en curso, todas las partes."
- **Reglas:** nunca hay más partes que comensales ("De 2 a N personas: no puede haber más que comensales en la mesa. Queda así para toda la mesa."). Si faltan comensales en el sistema, el mozo los sube ([GU-MZ-6](#gu-mz-6)).
- **Si algo falla:** [CO-15](solucion-de-problemas.md#co-15), [MZ-4](solucion-de-problemas.md#mz-4).

<a id="gu-co-10"></a>
### GU-CO-10 · Pagar un monto libre
*Quién lo hace:* 🙋 comensal
- **Para qué:** pagar la cantidad que quieras (por ejemplo, la mitad de lo que falta).
- **Pasos:**
  1. **Mi mesa → "Pagar"** y elegí **"Un monto"** (puede estar en **"Más opciones"**).
  2. Escribí el importe en **"Monto a pagar"** (por ejemplo 5000 o 5.000,50). "Tiene que ser mayor a cero y no superar lo que falta."
  3. Tocá **"Continuar"**, elegí medio y propina y confirmá.
- **Qué vas a ver:** el total calculado y, al confirmar, lo mismo que en [GU-CO-8](#gu-co-8). Si el importe no es válido: "Escribí un importe válido, por ejemplo 5000 o 5.000,50."
- **Si algo falla:** [CO-14](solucion-de-problemas.md#co-14).

<a id="gu-co-11"></a>
### GU-CO-11 · Pagar lo de una persona
*Quién lo hace:* 🙋 comensal
- **Para qué:** pagar todo lo que debe una persona de la mesa (sus ítems más su parte de lo compartido).
- **Antes de empezar:** haber cargado los nombres ([GU-CO-3](#gu-co-3)) y que el mozo o los comensales hayan asignado los ítems ([GU-CO-5](#gu-co-5)).
- **Pasos:**
  1. **Mi mesa → "Pagar"** y elegí **"Lo de una persona"** (dice **"Lo mío"** si ya elegiste "Soy …" y debés algo).
  2. En **"¿Lo de quién pagás?"** tocá el nombre (si ya elegiste quién sos, viene preseleccionado). "Incluye su parte de lo que se comparte."
  3. Tocá **"Continuar"**, elegí medio y propina y confirmá.
- **Qué vas a ver:** el total de esa persona. Si ya pagó mientras elegías: "{nombre} ya no tiene nada pendiente de pago. Elegí de nuevo." Si nadie debe nada: "Nadie tiene nada pendiente de pago."
- **Si algo falla:** [CO-16](solucion-de-problemas.md#co-16).

<a id="gu-co-12"></a>
### GU-CO-12 · Pagar ítems sueltos y fracciones
*Quién lo hace:* 🙋 comensal
- **Para qué:** pagar solo algunos ítems, o una parte de un ítem compartido (por ejemplo, un tercio de una pizza).
- **Pasos:**
  1. **Mi mesa → "Pagar"** y elegí **"Ítems y fracciones"** (puede estar en **"Más opciones"**).
  2. En **"Elegí los ítems"**, tocá cada ítem que querés sumar. "Podés pagar solo una parte: 1/2, 1/3… hasta 1/10."
  3. Para una parte, elegí en **"Cuánto del ítem"**: **"Entero"** o **"1/2"**, **"1/3"**… hasta **"1/10"**.
  4. Tocá **"Continuar"**, elegí medio y propina y confirmá.
- **Qué vas a ver:** los ítems tomados quedan marcados: "Pagado", "Otra persona lo está pagando" o "Bonificado" (un ítem bonificado no se paga). Si alguien tomó un ítem mientras elegías: "Alguien ya eligió o pagó: …. Lo sacamos de lo que elegiste; revisá el monto." Si la mesa tiene menos saldo que lo elegido: "La mesa tiene menos saldo que lo que elegiste: pagás $X, que es lo que falta…"
- **Si algo falla:** [CO-16](solucion-de-problemas.md#co-16).

<a id="gu-co-13"></a>
### GU-CO-13 · Propina y medio de pago (Mercado Pago, efectivo o tarjeta)
*Quién lo hace:* 🙋 comensal (y 🧑‍🍳 mozo si el medio es efectivo o tarjeta: [GU-MZ-11](#gu-mz-11))
- **Para qué:** sumar una propina opcional y elegir cómo se paga.
- **Pasos:**
  1. En **"Propina (opcional)"** elegí **"Sin propina"**, **"10 %"**, **"15 %"** u **"Otra"** (**"Propina en pesos"**, por ejemplo 500). La propina va aparte: no baja lo que falta de la cuenta, y llega hasta el 100 % del monto.
  2. En **"¿Con qué pagás?"** elegí **"Mercado Pago"**, **"Efectivo"** o **"Tarjeta"**.
  3. Confirmá con el botón del resumen.
- **Qué vas a ver con efectivo o tarjeta:** "Avisando al mozo…" y después **"El mozo ya viene a cobrarte"** con "Pagás en efectivo" (o "Pagás con tarjeta"), el **"Total a cobrar"** y "Queda esperando hasta que el mozo confirme el cobro o lo canceles vos." Cuando el mozo cobra: "El mozo confirmó tu pago de $X. ¡Gracias!" Si cancelás con **"Cancelar"**: "El pedido de pago se canceló. No se cobró nada: podés elegir de nuevo."
- **Reglas:** el pedido de pago al mozo **no vence por tiempo**: queda esperando hasta que el mozo cobre o alguien cancele. El monto queda reservado mientras tanto.
- **Si algo falla:** [CO-14](solucion-de-problemas.md#co-14), [CO-18](solucion-de-problemas.md#co-18), [MP-5](solucion-de-problemas.md#mp-5).

<a id="gu-co-14"></a>
### GU-CO-14 · Seguir o cancelar un pago con Mercado Pago pendiente
*Quién lo hace:* 🙋 comensal (y 🧑‍🍳 mozo si no es quien inició el pago: [GU-MZ-12](#gu-mz-12))
- **Para qué:** retomar un pago que quedó a medias (volviste de Mercado Pago o recargaste la página) o liberarlo para pagar otro monto.
- **Pasos:**
  1. Arriba en **Mi mesa** aparece **"Tenés un pago pendiente con Mercado Pago"** con el **"Total del pago"**.
  2. Para retomarlo, tocá **"Seguir con el pago"** (o **"Seguir en Mercado Pago"**).
  3. Para pagar otro monto, tocá **"Cancelar pago"** y empezá de nuevo ("Si querés pagar otro monto, cancelá este pago y empezá de nuevo.").
- **Qué vas a ver:** "Estamos cancelando el pago en Mercado Pago…" mientras se confirma; si Mercado Pago ya lo está procesando: "Mercado Pago está procesando tu pago. Esperá la confirmación: por ahora no se puede cancelar." Si venció: "El tiempo para pagar terminó. Cancelá el pago para liberar el monto y empezá de nuevo."
- **Reglas:** solo cancela quien inició el pago ("Solo quien inició el pago puede cancelarlo: avisale al mozo."). Mientras hay un pago abierto, en lugar de **"Pagar"** aparece **"Ver mi pago"**.
- **Si algo falla:** [CO-12](solucion-de-problemas.md#co-12), [CO-19](solucion-de-problemas.md#co-19), [MP-1](solucion-de-problemas.md#mp-1), [MP-10](solucion-de-problemas.md#mp-10).

---

<a id="gu-comensal-reservas"></a>
## Comensal · Reservas

Se reserva **sin cuenta**, con nombre y teléfono. Hay una sola ventana horaria para todos los días (por defecto de 20:00 a 22:00), para 1 a 40 personas, y el cupo es por noche, en mesas.

<a id="gu-co-15"></a>
### GU-CO-15 · Reservar una mesa
*Quién lo hace:* 🙋 comensal
- **Para qué:** asegurar lugar para una noche.
- **Pasos:**
  1. Tocá **"Reservar"** en la barra de abajo ("Reservá tu mesa sin crear una cuenta: con tu nombre y tu teléfono alcanza.").
  2. Elegí la **"Fecha"**, la **"Hora"** ("Entre {desde} y {hasta}, los dos incluidos. Elegí el minuto que quieras.") y las **"Personas"** ("De 1 a 40 personas.").
  3. Mirá el aviso de cupo: **"Hay lugar"** o "Sin lugar para N esa noche".
  4. Completá **"Nombre"** (2 a 60 caracteres) y **"Teléfono"** ("Con código de área. Solo lo usamos para tu reserva."). **"Observaciones (opcional)"** sirve para "Alergias, cumpleaños, cochecito…".
  5. Tocá **"Reservar mesa"**.
- **Qué vas a ver:** **"¡Reserva confirmada!"** — "Tu reserva quedó hecha. Más abajo está tu enlace: guardalo." con **"Guardá este enlace"**, **"Compartir"** y **"Copiar enlace"** ("¡Enlace copiado!"). **El enlace es lo único que te permite ver y cancelar la reserva**: "Sin el enlace, para cambiarla tenés que llamar al bar."
- **Sin cupo:** "Sin cupo" — "No hay lugar esa noche para esa cantidad de personas." y "Estas noches cercanas tienen lugar:" con un botón **"Elegir"** por noche.
- **Reglas:** se reserva desde hoy hasta la ventana configurada (por defecto 30 días); una hora de hoy que ya pasó no sirve; no se puede repetir una reserva igual con el mismo teléfono; hay un tope de reservas activas por teléfono (por defecto 2).
- **Si algo falla:** [CO-20](solucion-de-problemas.md#co-20), [CO-21](solucion-de-problemas.md#co-21), [CO-22](solucion-de-problemas.md#co-22), [CO-23](solucion-de-problemas.md#co-23).

<a id="gu-co-16"></a>
### GU-CO-16 · Ver, cancelar y recibir el recordatorio de una reserva
*Quién lo hace:* 🙋 comensal
- **Para qué:** consultar tu reserva, cancelarla o pedir el aviso del día.
- **Antes de empezar:** tener el enlace de la reserva ([GU-CO-15](#gu-co-15)).
- **Pasos:**
  1. Abrí el enlace: se muestra **"Tu reserva"** con "Fecha", "Hora", "Personas", "A nombre de", "Observaciones" y "Estado".
  2. Para recibir el recordatorio, tocá **"Avisarme"** en **"Avisarme el día de la reserva"** y aceptá el permiso del navegador.
  3. Para cancelar, tocá **"Cancelar reserva"** y confirmá con **"Sí, cancelar"** ("Vas a liberar el lugar y no se puede deshacer."; o **"No, mantener"**).
  4. Para reservar otra, **"Hacer otra reserva"**.
- **Qué vas a ver:** al activar el aviso, "Listo: te vamos a avisar el día de tu reserva." (se desactiva con **"Ya no avisarme"**). Al cancelar, "Reserva cancelada."
- **Reglas:** el recordatorio sale **a las 12:00 del día de la reserva**, solo a ese dispositivo. Desde el enlace solo se cancela **antes de la hora** y mientras la reserva esté vigente; después, "Ya no se puede cancelar desde acá. Si necesitás cambiar algo, comunicate con el bar."
- **Si algo falla:** [CO-24](solucion-de-problemas.md#co-24), [CO-25](solucion-de-problemas.md#co-25), [CO-25b](solucion-de-problemas.md#co-25b).

---

<a id="gu-comensal-take-away"></a>
## Comensal · Take-away

Se pide para retirar en el local, en **Take away**. El carrito y la lista **"Tus pedidos"** viven **en ese navegador**: otro celular o el modo privado empiezan vacíos.

<a id="gu-co-17"></a>
### GU-CO-17 · Armar el pedido de take away
*Quién lo hace:* 🙋 comensal
- **Para qué:** elegir qué llevarte.
- **Antes de empezar:** el take away tiene que estar abierto: dentro del horario del bar y sin pausa.
- **Pasos:**
  1. Tocá **"Take away"** en la barra de abajo ("Pedí para retirar en el local. Si estás sentado en el bar, pedile al mozo.").
  2. Abrí un plato, elegí sus variantes obligatorias, escribí **"Notas para la cocina"** si querés (hasta 140 caracteres) y ajustá la cantidad con **"Menos"** / **"Más"**.
  3. Tocá **"Agregar al pedido"**. Aparece "Agregado al pedido." con el enlace **"Ver pedido"**.
  4. Repetí con los platos que quieras y tocá **"Ver pedido"** (el atajo aparece sobre la barra de abajo cuando el carrito tiene algo).
- **Qué vas a ver:** la pantalla **"Tu pedido"** con cada ítem, su precio y los botones **"Quitar"**, "−" y "+". Con el carrito vacío: "Todavía no pediste nada" y "Elegí algo de la carta de take away y agregalo al pedido."
- **Reglas:** el pedido admite hasta 50 ítems, cantidades de 1 a 99 por ítem y notas de hasta 140 caracteres. Un plato agotado no se puede confirmar: "“{plato}” está agotado. Quitalo para poder confirmar."
- **Si algo falla:** [CO-26](solucion-de-problemas.md#co-26), [CO-29](solucion-de-problemas.md#co-29), [AC-6](solucion-de-problemas.md#ac-6).

<a id="gu-co-18"></a>
### GU-CO-18 · Confirmar el pedido y pagar
*Quién lo hace:* 🙋 comensal
- **Para qué:** dejar el pedido hecho en la cocina.
- **Pasos:**
  1. En **"Tu pedido"**, completá **"Tus datos"**: **"Nombre"** (2 a 60 caracteres) y **"Teléfono"** (con código de área). Si ingresaste con tu cuenta, se completan solos.
  2. En **"Retiro"** elegí **"Lo antes posible (~N min)"** o una franja de hora (se ofrecen cada 15 minutos).
  3. Si el pago online está disponible, en **"Forma de pago"** elegí **"Pagar al retirar"** o **"Pagar online con Mercado Pago"**.
  4. Revisá el total (**"Total a pagar al retirar"** o **"Total a pagar online"**) y tocá **"Confirmar pedido"** (o **"Confirmar y pagar"** si es online).
- **Qué vas a ver:** vas al seguimiento ([GU-CO-19](#gu-co-19)). Si pagás online: "Te llevamos a Mercado Pago para pagar. El pedido entra a la cocina cuando se aprueba el pago."
- **Reglas:** "Lo antes posible" es el momento actual más el tiempo de preparación (por defecto 20 minutos) y no puede caer después del cierre. Un pago online sin aprobar **vence a los 30 minutos** y el pedido se cancela. Hay un tope de **2 pedidos sin pagar abiertos por teléfono**.
- **Si algo falla:** [CO-26](solucion-de-problemas.md#co-26), [CO-27](solucion-de-problemas.md#co-27), [CO-28](solucion-de-problemas.md#co-28), [CO-31](solucion-de-problemas.md#co-31), [MP-4](solucion-de-problemas.md#mp-4).

<a id="gu-co-19"></a>
### GU-CO-19 · Seguir, pagar y cancelar un pedido de take away
*Quién lo hace:* 🙋 comensal
- **Para qué:** saber en qué está tu pedido y cuándo retirarlo.
- **Pasos:**
  1. Después de confirmar se abre **"Tu pedido"**. Más tarde podés volver con el enlace guardado o desde **"Tus pedidos"** (en la pantalla "Tu pedido" de ese mismo navegador; guarda hasta 10 pedidos).
  2. Mirá el estado: **"Recibido"**, **"Aceptado"**, **"En preparación"**, **"Listo para retirar"**, **"Entregado"** o **"Cancelado"**.
  3. Si elegiste pagar online y no se aprobó, tocá **"Intentar de nuevo"** o **"Pagar en el local"**.
  4. Para cancelar, tocá **"Cancelar pedido"**: solo se puede mientras el estado es "Recibido".
- **Qué vas a ver:** "Retiro: …", "No hay pedidos antes que el tuyo." o "Pedidos antes que el tuyo: N." y, si se pasó la hora, "Tu pedido viene demorado. Gracias por la paciencia." Cuando el pago está aprobado: "Pago aprobado" y el recibo para descargar (**"Descargar recibo"**). Un pedido aceptado ya no se cancela desde acá: "comunicate con el bar".
- **Ojo:** el seguimiento se actualiza en vivo con la página abierta; no manda avisos al celular.
- **Si algo falla:** [CO-30](solucion-de-problemas.md#co-30), [CO-31](solucion-de-problemas.md#co-31), [CO-35](solucion-de-problemas.md#co-35), [MP-1](solucion-de-problemas.md#mp-1).

---

<a id="gu-comensal-viandas"></a>
## Comensal · Viandas

<a id="gu-co-20"></a>
### GU-CO-20 · Pedir una vianda
*Quién lo hace:* 🙋 comensal
- **Para qué:** reservar tu vianda del día para retirarla en el bar.
- **Antes de empezar:** pedir una vianda **requiere cuenta** ([GU-CO-22](#gu-co-22)). Sin sesión ves "Para pedir una vianda necesitás una cuenta." con el botón **"Ingresar"**; con sesión pero sin perfil, "Para pedir una vianda tenés que registrarte en tu cuenta." con **"Ir a Mi cuenta"**.
- **Pasos:**
  1. En **"Hoy"** tocá **"Pedir vianda"** (o entrá a **Viandas**).
  2. Elegí el día en las solapas (**"Hoy"** o **"Mañana"**). Arriba se lee el horario: "Retiro de 12:00 a 14:00 · pedí hasta las 11:00".
  3. En el plato, elegí la **"Guarnición"** y la **"Cantidad"** (de 1 a 10).
  4. Si tu perfil no tiene teléfono, completá **"Teléfono"**.
  5. Elegí la forma de pago si aparece (**"Pagar al retirar"** / **"Pagar online con Mercado Pago"**) y tocá **"Confirmar vianda"**.
- **Qué vas a ver:** "¡Listo! Tu vianda está confirmada. La ves abajo en Mis viandas." (o, si pagás online, "¡Listo! Tu vianda espera el pago. La ves abajo en Mis viandas para pagarla.").
- **Reglas:** solo se piden viandas para hoy y mañana, hasta la hora de cierre; el cupo se descuenta al confirmar ("Quedan N" / "Agotado"). Si cerraron: "Ya cerraron los pedidos para este día."
- **Si algo falla:** [CO-32](solucion-de-problemas.md#co-32), [CO-31](solucion-de-problemas.md#co-31).

<a id="gu-co-21"></a>
### GU-CO-21 · Ver y cancelar mis viandas
*Quién lo hace:* 🙋 comensal
- **Para qué:** controlar tus pedidos de vianda y cancelarlos si hace falta.
- **Antes de empezar:** haber ingresado con tu cuenta.
- **Pasos:**
  1. Entrá a **Viandas** y bajá hasta **"Mis viandas"**.
  2. Mirá el estado de cada una: **"Confirmado"**, **"Lista para retirar"**, **"Retirada"** o **"Cancelada"**, con "Pagada online", "Pago online" o "Pago al retirar".
  3. Para cancelar, tocá **"Cancelar"** (solo aparece mientras el día está abierto).
  4. Si el pago online falló, usá **"Intentar de nuevo"** o **"Pagar en el local"**.
- **Qué vas a ver:** cada vianda con su cantidad, guarnición, fecha, franja y total; con pago aprobado, "Pago aprobado" y el recibo.
- **Si algo falla:** [CO-32](solucion-de-problemas.md#co-32), [CO-35](solucion-de-problemas.md#co-35).

---

<a id="gu-comensal-perfil"></a>
## Comensal · Perfil

<a id="gu-co-22"></a>
### GU-CO-22 · Ingresar y completar el perfil ("Mi cuenta")
*Quién lo hace:* 🙋 comensal
- **Para qué:** tener cuenta para pedir viandas y ver o corregir tus datos.
- **Pasos:**
  1. Tocá **"Mi cuenta"** en la barra de abajo. Si no ingresaste: "Ingresá para ver tu cuenta" con el botón **"Ingresar"** (Google o un código por email: [GU-AC-1](#gu-ac-1)).
  2. Con la sesión iniciada, en **"Completá tu perfil"** escribí **"Nombre"** y, si querés, **"Teléfono (opcional)"** (con código de área, por ejemplo +54 11 5555-1234).
  3. Marcá **"Acepto la política de privacidad (versión N)."** y tocá **"Registrarme"**.
  4. Más adelante, en **"Tus datos"** podés tocar **"Corregir mis datos"** y **"Guardar"**.
- **Qué vas a ver:** "Listo, ya sos cliente." y, en "Tus datos", tu nombre, teléfono, email y la fecha en que aceptaste la política. Al corregir: "Datos actualizados." Para salir de la cuenta, **"Salir"**.
- **Ojo:** el texto de la política de privacidad todavía no está publicado (el enlace dice "Política de privacidad (texto pendiente)").
- **Si algo falla:** [CO-33](solucion-de-problemas.md#co-33), [AC-1](solucion-de-problemas.md#ac-1), [AC-7](solucion-de-problemas.md#ac-7).

<a id="gu-co-23"></a>
### GU-CO-23 · Pedir la baja
*Quién lo hace:* 🙋 comensal
- **Para qué:** que se borren tus datos personales y tu cuenta.
- **Antes de empezar:** haber ingresado a **Mi cuenta**.
- **Pasos:**
  1. En **Mi cuenta → "Pedir la baja"**, tocá **"Pedir la baja"**.
  2. Leé "¿Seguro que querés darte de baja?" y confirmá con **"Sí, borrar mis datos"** (o **"No, volver"**).
- **Qué vas a ver:** "Borrando tus datos…". Se borran tu nombre, teléfono, email, perfil de cliente y cuenta de ingreso; **los pagos y registros contables del bar se conservan, sin tus datos personales**. No se puede deshacer. Si también sos personal del bar, tu cuenta de ingreso y tu acceso se mantienen y solo se borran tus datos de cliente.
- **Si algo falla:** [CO-33](solucion-de-problemas.md#co-33).

---

<a id="gu-comensal-opiniones"></a>
## Comensal · Quejas y reseñas

<a id="gu-co-24"></a>
### GU-CO-24 · Dejar una queja o reseña anónima
*Quién lo hace:* 🙋 comensal
- **Para qué:** contarle algo al bar sin decir quién sos.
- **Pasos:**
  1. En **Hoy** o en **Mi mesa**, tocá **"Dejanos tu queja o reseña anónima"**.
  2. Escribí en **"Contanos qué te pareció"** (hasta 1000 caracteres) y tocá **"Enviar"**.
- **Qué vas a ver:** "¡Gracias! Ya nos llegó tu mensaje."
- **Reglas:** no se guarda tu nombre, tu cuenta, tu mesa ni ningún otro dato, aunque hayas ingresado. El bar ve solo el texto y el día.

---

<a id="gu-mozo-mesas-y-comandas"></a>
## Mozo · Mesas y comandas

<a id="gu-mz-1"></a>
### GU-MZ-1 · Entrar a "Mis mesas" y activar el sonido
*Quién lo hace:* 🧑‍🍳 personal del bar (mozo)
- **Para qué:** ver tu salón: mesas libres y ocupadas, pedidos de ingreso, llamados y pedidos listos.
- **Antes de empezar:** tener cuenta de personal con el permiso "Abrir mesas" ([GU-AC-1](#gu-ac-1)). La app te lleva sola a **Mis mesas**.
- **Pasos:**
  1. Entrá por **Ingresar** ([GU-AC-1](#gu-ac-1)): aterrizás en **"Mis mesas"**.
  2. Si atendés llamados, tocá **"Activar sonido de llamados"** (el navegador pide un toque para habilitar el audio; se recuerda **por dispositivo**). Para apagarlo, **"Silenciar llamados"**.
  3. Mirá las mesas agrupadas por sector (o "Sin sector"). Cada tarjeta dice **"Libre"** u **"Ocupada"**, con "N comensales", "Abierta hace …" y "N dispositivos".
- **Qué vas a ver:** en las mesas con novedades, "N quiere entrar" / "N quieren entrar" (pedidos de ingreso), "N listo" / "N listos" (pedidos para entregar) y, si un comensal llama, los motivos con el botón **"Voy"**. Arriba, la franja **"Pedidos de ingreso"** junta los pedidos de todas las mesas. Sin mesas activas: "Salón tranquilo" y "Cuando haya mesas activas en el salón, aparecen acá." Cuando entra un llamado nuevo se anuncia "Llamado nuevo".
- **Si algo falla:** [MZ-18](solucion-de-problemas.md#mz-18), [CX-1](solucion-de-problemas.md#cx-1), [AC-1](solucion-de-problemas.md#ac-1), [AC-3](solucion-de-problemas.md#ac-3).

<a id="gu-mz-2"></a>
### GU-MZ-2 · Abrir una mesa
*Quién lo hace:* 🧑‍🍳 personal del bar (mozo)
- **Para qué:** empezar la sesión de una mesa para que los comensales puedan entrar.
- **Antes de empezar:** la mesa tiene que estar activa en el Salón ([GU-PA-6](#gu-pa-6)) y libre.
- **Pasos:**
  1. En **"Mis mesas"**, tocá la tarjeta de una mesa **"Libre"**.
  2. Escribí la **"Cantidad de comensales"** ("Entre 1 y 50.").
  3. Si la mesa tiene reserva, elegila en **"Reserva de hoy"** (opcional: [GU-MZ-9](#gu-mz-9)).
  4. Tocá **"Abrir mesa"**.
- **Qué vas a ver:** "Mesa N abierta. Los comensales escanean el QR y vos los habilitás desde acá." La mesa pasa a **"Ocupada"**.
- **Si algo falla:** [MZ-1](solucion-de-problemas.md#mz-1).

<a id="gu-mz-3"></a>
### GU-MZ-3 · Aceptar o rechazar pedidos de ingreso y sacar dispositivos
*Quién lo hace:* 🧑‍🍳 personal del bar (mozo)
- **Para qué:** decidir quién entra a la mesa desde su celular.
- **Pasos:**
  1. En **"Mis mesas"**, las mesas con pedidos se resaltan ("N quiere entrar"). Tocá la mesa (o usá la franja **"Pedidos de ingreso"** de arriba).
  2. En **"Pedidos de ingreso"** ("Pidió entrar hace …") tocá **"Aceptar"** a quien está en la mesa o **"Rechazar"** al resto.
  3. Para sacar a un dispositivo que ya estaba, en **"Dispositivos"** tocá **"Revocar"** junto a su fila (estado **"Activo"**).
- **Qué vas a ver:** "Pedido aceptado.", "Pedido rechazado." o "Acceso revocado." Los estados de cada dispositivo: **"Esperando"**, **"Activo"**, **"Rechazado"**, **"Revocado"**, **"Vencido"**.
- **Reglas:** un pedido sin respuesta vence a los 10 minutos; el nuevo pedido de un mismo celular reemplaza al anterior.
- **Si algo falla:** [MZ-5](solucion-de-problemas.md#mz-5), [CO-3](solucion-de-problemas.md#co-3), [CO-5](solucion-de-problemas.md#co-5).

<a id="gu-mz-4"></a>
### GU-MZ-4 · Cargar la comanda (pedido de la mesa)
*Quién lo hace:* 🧑‍🍳 personal del bar (mozo)
- **Para qué:** pasarle a cocina y barra lo que pidió la mesa, a nombre de quien corresponda.
- **Antes de empezar:** mesa abierta y permiso "Cargar pedidos".
- **Pasos:**
  1. En **Mis mesas**, abrí la mesa y tocá **"Pedidos de la mesa"**; se abre la mesa con tres pestañas: **"Cargar pedido"**, **"Ítems de la mesa"** y **"Cuenta"**.
  2. En **"Cargar pedido"** buscá el plato en **"Buscar producto"** ("Escribí parte del nombre.") y tocá **"Elegir"** o **"Agregar"**. Si tiene variantes, elegí las obligatorias ("Elegí las opciones obligatorias."). Si el producto tiene un 2x1 activo en ese momento, aparece **"2x1: la 2.ª sale gratis"**.
  3. Ajustá la **"Cantidad"** con **"Menos"** / **"Más"** y, si hace falta, agregá una **"Nota"** para la cocina (por ejemplo "sin cebolla", hasta 140 caracteres).
  4. En **"A nombre de"** elegí quién lo pidió: un nombre, **"De todos"** o **"+ nombre"** para sumar a alguien (**"Nombre de la persona"**, hasta 30 caracteres, **"Agregar"**). El nombre elegido queda para los próximos ítems.
  5. Revisá **"Comanda"** (con "Tocá un producto para sumarlo." si está vacía) y tocá **"Enviar a cocina (N)"**.
- **Si se terminó un producto:** con el permiso "Marcar platos sin stock", tocá **"¿Se terminó algo?"** y después el producto: deja de ofrecerse por hoy. Otro toque lo vuelve a ofrecer, y **"Listo"** vuelve a la carga. Sin internet no aparece.
- **Qué vas a ver:** "Pedido enviado a cocina." y la app pasa a la pestaña **"Ítems de la mesa"**, donde el pedido figura una sola vez.
- **Reglas:** hasta 50 ítems por pedido y cantidades de 1 a 99. Si se corta internet al enviar: "Sin conexión: el envío no está confirmado. Se reintenta solo con la misma clave; no lo cargues de nuevo." — **no cargues los ítems otra vez**: tocá **"Reintentar envío"** ("No pudimos confirmar el envío. Reintentá: no se duplica."). La comanda a medio armar se guarda **en este dispositivo**. Revisá la comanda antes de enviar: dos toques en el mismo instante pueden perder un ítem ([AB-3](solucion-de-problemas.md#ab-3)).
- **Si algo falla:** [MZ-6](solucion-de-problemas.md#mz-6), [MZ-7](solucion-de-problemas.md#mz-7), [MZ-9](solucion-de-problemas.md#mz-9), [AB-3](solucion-de-problemas.md#ab-3).

<a id="gu-mz-5"></a>
### GU-MZ-5 · Ver los ítems de la mesa, entregar y anular
*Quién lo hace:* 🧑‍🍳 personal del bar (mozo)
- **Para qué:** seguir el estado de cada ítem y corregir errores.
- **Pasos:**
  1. En la mesa, tocá la pestaña **"Ítems de la mesa"**. Cada ítem muestra su estado: **"Pendiente"**, **"En preparación"**, **"Listo"** o **"Entregado"**.
  2. Cuando lo llevás a la mesa, tocá **"Entregado"**.
  3. Para anular un ítem, tocá **"Anular"**, elegí el motivo (**"Error al cargar"**, **"El cliente cambió de idea"**, **"Sin stock"** u **"Otro"**, que pide un texto de hasta 500 caracteres) y tocá **"Anular ítem"**.
- **Qué vas a ver:** "Ítem entregado." o "Ítem anulado." (el ítem queda tachado como **"Anulado"**). Si estaba en preparación, la cocina recibe el aviso. Sin ítems: "Todavía no hay ítems en esta mesa."
- **Reglas:** la anulación pide motivo y queda en Auditoría. Un ítem ya **cobrado** no se anula sin devolución ([GU-PA-17](#gu-pa-17)).
- **Si algo falla:** [MZ-8](solucion-de-problemas.md#mz-8), [PA-23](solucion-de-problemas.md#pa-23).

<a id="gu-mz-6"></a>
### GU-MZ-6 · Cambiar la cantidad de comensales
*Quién lo hace:* 🧑‍🍳 personal del bar (mozo)
- **Para qué:** ajustar los comensales cuando llega más gente (o se va), para poder tener más nombres o más partes iguales.
- **Antes de empezar:** mesa abierta y permiso "Abrir mesas".
- **Pasos:**
  1. En la mesa, arriba de las pestañas, tocá **"Cambiar"** junto a "N comensales".
  2. En **"Cantidad de comensales"** usá **"Uno más"** o **"Uno menos"** (de 1 a 50).
  3. Tocá **"Guardar"** (o **"Cancelar"**).
- **Qué vas a ver:** "Ahora la mesa tiene N comensales."
- **Reglas:** los nombres y las partes iguales no pueden superar la cantidad: no se puede bajar por debajo de lo ya fijado.
- **Si algo falla:** [MZ-4](solucion-de-problemas.md#mz-4).

---

<a id="gu-mozo-cuenta-descuentos-y-cobros"></a>
## Mozo · Cuenta, descuentos y cobros

<a id="gu-mz-7"></a>
### GU-MZ-7 · Ver la cuenta y asignar ítems a personas
*Quién lo hace:* 🧑‍🍳 personal del bar (mozo)
- **Para qué:** ver cuánto debe la mesa y a nombre de quién va cada ítem.
- **Pasos:**
  1. En la mesa, tocá la pestaña **"Cuenta"**: arriba aparecen los pedidos de pago y los pagos pendientes (si hay), después **"La cuenta"** y **"Cómo viene el pago"** (Pagado / Falta / En proceso / Reservado por comensales). Cada promo aplicada tiene su propia línea en la cuenta, por ejemplo **"Promo 2x1 −$ 14.000"** o **"Promo {nombre} −{monto}"**.
  2. Para cambiar a quién va un ítem, tocá **"Asignar ítems"** (**"A nombre de quién va cada ítem"**), elegí uno o varios nombres (o **"De todos"**) y tocá **"Guardar"**. Para sumar a alguien, **"+ nombre"** → **"Agregar"**.
- **Qué vas a ver:** "Listo, el ítem quedó asignado." y, en **"Cuenta por persona"**, cada nombre con su **"Subtotal"** y "Falta $X" / "Al día".
- **Reglas:** un ítem con pago, total o parcial, o con un pago en curso, no se reasigna ("Ya tiene un pago, entero o en parte: no se puede cambiar a quién va."). Los comensales también pueden marcar quién pidió qué ([GU-CO-5](#gu-co-5)).
- **Si algo falla:** [MZ-14](solucion-de-problemas.md#mz-14).

<a id="gu-mz-8"></a>
### GU-MZ-8 · Aplicar un descuento
*Quién lo hace:* 🧑‍🍳 personal del bar (mozo)
- **Para qué:** bonificar un ítem o toda la cuenta, con motivo y quién lo autorizó.
- **Antes de empezar:** permiso para aplicar descuentos, y que el dueño haya dado "Autorizar y aprobar descuentos" a algún rol: si no, "Todavía no hay nadie que pueda autorizar descuentos. El dueño tiene que darle el permiso a un rol en Roles."
- **Pasos:**
  1. En **Mesa → "Cuenta"**, tocá **"Descuento a la cuenta"** (o **"Descuento"** en un ítem).
  2. Elegí el **"Tipo"** (**"Porcentaje (%)"** o **"Monto ($)"**) y escribí el valor (porcentaje de 1 a 100; monto mayor a cero).
  3. Escribí el **"Motivo"** (hasta 500 caracteres; por ejemplo "familia del dueño").
  4. En **"Autorizado por"** elegí a quien lo autorizó.
  5. Tocá **"Aplicar descuento"**.
- **Qué vas a ver:** "Descuento aplicado." y el descuento en la lista **"Descuentos"** con su estado (**"Aplicado"**, **"Pendiente de aprobación"**, **"Rechazado"** o **"Anulado"**), "Autorizó …" y "Lo cargó …". Si el bar activó los límites por rol y el descuento supera el tope: "El descuento queda pendiente: espera la aprobación de un encargado y todavía no se descuenta."
- **Para anular un descuento:** en la lista **"Descuentos"** tocá **"Anular"**, escribí el motivo (opcional) y **"Anular descuento"** ("Descuento anulado.").
- **Reglas:** no se descuenta sobre ítems ya pagados ni anulados. Cada descuento le llega al dueño como aviso y queda en Auditoría.
- **Si algo falla:** [MZ-10](solucion-de-problemas.md#mz-10), [MZ-11](solucion-de-problemas.md#mz-11), [MZ-11b](solucion-de-problemas.md#mz-11b).

<a id="gu-mz-9"></a>
### GU-MZ-9 · Asociar una reserva y aplicar el beneficio del anfitrión
*Quién lo hace:* 🧑‍🍳 personal del bar (mozo)
- **Para qué:** marcar que la mesa viene con reserva y, en grupos de 5 o más, que el anfitrión no paga lo suyo.
- **Antes de empezar:** la reserva tiene que ser de hoy, estar confirmada y no estar asociada a otra mesa.
- **Pasos:**
  1. En **Mis mesas**, abrí la mesa. En **"Reserva de hoy"** ("Si la mesa tiene reserva, elegila: queda marcada como que llegó.") elegí la reserva ("hora · nombre · personas") y tocá **"Asociar reserva"**. Para sacarla, **"Quitar reserva"**.
  2. Para el beneficio, en **Mesa → "Cuenta" → "Beneficio del anfitrión"** ("En grupos de 5 o más, el anfitrión no paga lo suyo. Se puede aplicar una sola vez por mesa."), confirmá **"Presentes en la mesa"** (mínimo 5) y marcá los **"Ítems del anfitrión"**.
  3. Tocá **"Aplicar beneficio"**.
- **Qué vas a ver:** "Reserva asociada a la mesa." y, al aplicar, "Beneficio del anfitrión aplicado." Para anularlo, se anula ese descuento ([GU-MZ-8](#gu-mz-8)): queda disponible de nuevo.
- **Reglas:** el anfitrión es quien reservó; se aplica una sola vez por mesa y no se puede quitar la reserva una vez aplicado el beneficio.
- **Si algo falla:** [MZ-19](solucion-de-problemas.md#mz-19).

<a id="gu-mz-10"></a>
### GU-MZ-10 · Cobrar la mesa a mano
*Quién lo hace:* 🧑‍🍳 personal del bar (mozo)
- **Para qué:** registrar un cobro en efectivo, transferencia o tarjeta (todo, una parte, un monto, lo de una persona o ítems y fracciones).
- **Antes de empezar:** permiso para registrar cobros y saldo pendiente ("La mesa no tiene saldo para cobrar." si no hay).
- **Pasos:**
  1. En **Mesa → "Cuenta"**, mirá **"Cómo viene el pago"**. Para cobrar todo, tocá **"Efectivo"**, **"Tarjeta"** o **"Transferencia"** (cada botón muestra el total) y confirmá con **"Sí, cobrar"**. Listo.
  2. Para dividir, sumar propina o cobrar otra cosa, tocá **"Dividir, propina u otro monto"**. En **"Medio de pago"** elegí **"Efectivo"**, **"Transferencia"** o **"Tarjeta"**.
  3. En **"Qué se cobra"** elegí **"Todo lo que falta"**, **"Una parte"** (primero **"¿Entre cuántos se divide la mesa?"** → **"Dividir entre N"**), **"Un monto"** (**"Monto a cobrar"**), **"Lo de una persona"** (**"¿Lo de quién?"**) o **"Ítems y fracciones"** (**"Elegí los ítems"**, 1/2 hasta 1/10).
  4. En **"Propina (va aparte)"** elegí **"Sin propina"**, **"10 %"**, **"15 %"** u **"Otro monto"**.
  5. Tocá el botón de confirmar, que dice por ejemplo **"Cobrar $X en efectivo"**.
- **Qué vas a ver:** "Cobraste $X." y el cobro en **"Cobros registrados"** ("Cargado por …"). El monto lo calcula el servidor; un doble toque no cobra dos veces.
- **Para anular un cobro manual:** en **"Cobros registrados"** tocá **"Anular"**, escribí el **"Motivo de la anulación"** (obligatorio, queda registrado) y **"Anular el cobro"** ("Cobro anulado."). Un pago de Mercado Pago no se anula: se devuelve desde el panel ([GU-PA-17](#gu-pa-17)).
- **Si algo falla:** [MZ-12](solucion-de-problemas.md#mz-12), [MZ-13](solucion-de-problemas.md#mz-13), [MZ-4b](solucion-de-problemas.md#mz-4b).

<a id="gu-mz-11"></a>
### GU-MZ-11 · Cobrar lo que pidió un comensal ("Quieren pagar")
*Quién lo hace:* 🧑‍🍳 personal del bar (mozo)
- **Para qué:** atender el pedido de un comensal que quiere pagar con efectivo o tarjeta.
- **Pasos:**
  1. Cuando un comensal lo pide, el mozo recibe un llamado en **Mis mesas** con el atajo **"Ir a la cuenta"**. En **Mesa → "Cuenta"** aparece **"Quieren pagar"**: "Quiere pagar con efectivo" (o tarjeta), con **"Monto"**, **"Propina"** y **"Total a cobrar"**.
  2. Andá a la mesa y cobrá.
  3. Tocá **"Cobrado"**. Si se arrepienten, **"Cancelar"**.
- **Qué vas a ver:** "Cobraste $X." o "Pedido cancelado." El pedido libera o aplica el monto reservado.
- **Reglas:** el pedido no vence por tiempo; sigue ahí hasta que lo cobres o alguien lo cancele.
- **Si algo falla:** [MZ-15](solucion-de-problemas.md#mz-15), [CO-18](solucion-de-problemas.md#co-18).

<a id="gu-mz-12"></a>
### GU-MZ-12 · Cancelar un pago con Mercado Pago de un comensal
*Quién lo hace:* 🧑‍🍳 personal del bar (mozo)
- **Para qué:** liberar el saldo cuando un pago online de la mesa se trabó o el comensal se arrepintió.
- **Pasos:**
  1. En **Mesa → "Cuenta"**, buscá **"Pagos con Mercado Pago pendientes"** (cada uno dice "Comensal N", "Iniciado a las …" y su estado: **"Preparando el pago"**, **"Esperando el pago en Mercado Pago"** o **"Mercado Pago lo está procesando"**).
  2. Tocá **"Cancelar pago"**.
- **Qué vas a ver:** "Cancelación pedida: se confirma con Mercado Pago antes de liberar el monto." Si Mercado Pago ya cobró, **no se cancela**: se aplica a la mesa.
- **Reglas:** no hay botón "Cobrado" para Mercado Pago: solo Mercado Pago aprueba. Un pago de mesa vence solo a los 15 minutos.
- **Si algo falla:** [MZ-16](solucion-de-problemas.md#mz-16), [MZ-4b](solucion-de-problemas.md#mz-4b), [MP-1](solucion-de-problemas.md#mp-1).

<a id="gu-mz-13"></a>
### GU-MZ-13 · Cerrar la mesa
*Quién lo hace:* 🧑‍🍳 personal del bar (mozo)
- **Para qué:** terminar la sesión cuando los comensales se van.
- **Antes de empezar:** permiso "Cerrar mesas". No puede haber pagos en curso.
- **Pasos:**
  1. Con la mesa **pagada**, en **Mesa → "Cuenta"** tocá **"Cerrar la mesa"** ("La mesa está al día. Sigue abierta por si piden algo más.").
  2. O, desde **Mis mesas** → la mesa → **"Cerrar mesa"**: la app pregunta **"¿Cerrar la mesa?"**.
  3. Si hay ítems sin preparar, avisa "Hay N ítems sin preparar: se anulan con motivo «mesa cerrada» y salen de la cocina." Si da igual, tocá **"Sí, cerrar mesa"**; si no, **"No, volver"**.
  4. Si queda saldo pendiente, pide el **"Motivo del cierre"** ("La mesa tiene saldo pendiente. Indicá el motivo para cerrarla.", hasta 500 caracteres) y tocá **"Cerrar con motivo"**.
- **Qué vas a ver:** "Mesa cerrada." y la mesa vuelve a **"Libre"**.
- **Reglas:** al cerrar se anulan los ítems pendientes o en preparación y se revocan todos los accesos de los comensales. Los ítems ya pagados no se anulan: haría falta una devolución. Con un pago en curso, no se puede cerrar: "La mesa tiene un pago en curso: esperá a que se resuelva antes de cerrarla."
- **Si algo falla:** [MZ-2](solucion-de-problemas.md#mz-2), [MZ-3](solucion-de-problemas.md#mz-3), [MZ-4b](solucion-de-problemas.md#mz-4b), [AB-2](solucion-de-problemas.md#ab-2).

---

<a id="gu-mozo-llamados-y-listos"></a>
## Mozo · Llamados y listos para entregar

<a id="gu-mz-14"></a>
### GU-MZ-14 · Atender un llamado de mesa
*Quién lo hace:* 🧑‍🍳 personal del bar (mozo)
- **Para qué:** responderle a la mesa que llamó.
- **Antes de empezar:** permiso "Atender llamados".
- **Pasos:**
  1. En **Mis mesas**, la tarjeta de la mesa que llama lista los motivos ("Pedir la cuenta", "Quiero pedir", "Necesito algo", "Otro" con su texto o "Quiere pagar con efectivo/tarjeta").
  2. Tocá **"Voy"**: cierra todos los llamados de esa mesa.
- **Qué vas a ver:** "Listo, avisaste que vas." El comensal ve "El mozo va para tu mesa". Si dice "Ese llamado ya no está pendiente.", otro mozo ya lo atendió o se canceló al cerrar la mesa.
- **Si algo falla:** [MZ-18](solucion-de-problemas.md#mz-18).

<a id="gu-mz-15"></a>
### GU-MZ-15 · Entregar los pedidos listos
*Quién lo hace:* 🧑‍🍳 personal del bar (mozo)
- **Para qué:** llevar a la mesa lo que la cocina o la barra ya terminó.
- **Antes de empezar:** permiso "Cargar pedidos" (sin él, la sección no se muestra).
- **Pasos:**
  1. En **Mis mesas**, arriba, la sección **"Listos para entregar"** muestra cada pedido listo (canal y hora, y sus ítems), con un contador "N listos".
  2. Llevá el pedido y tocá **"Entregado"**.
- **Qué vas a ver:** "Pedido entregado." Sin pedidos: "No hay pedidos esperando entrega."
- **Reglas:** el pedido figura acá solo cuando **todos** sus ítems están listos; los de mesas cerradas no se muestran.
- **Si algo falla:** [MZ-17](solucion-de-problemas.md#mz-17), [CB-4](solucion-de-problemas.md#cb-4).

---

<a id="gu-cocina-y-barra"></a>
## Cocina y barra

La cocina ve su cola **sin importes** y solo cambia estados de preparación (no anula ni borra).

<a id="gu-cb-1"></a>
### GU-CB-1 · Entrar a la cola y elegir el sector
*Quién lo hace:* 🧑‍🍳 personal del bar (cocina / barra)
- **Para qué:** ver las comandas que le tocan a tu sector, en orden de llegada.
- **Antes de empezar:** permiso "Preparar comandas". La app te lleva a **Cocina** al ingresar si no tenés permisos de mozo ni de panel.
- **Pasos:**
  1. Ingresá ([GU-AC-1](#gu-ac-1)): aterrizás en **"Cocina"**.
  2. En **"Sector"** elegí **"Todos"** (o **"Todos mis sectores"**) o un sector puntual. La elección se guarda en el dispositivo.
  3. Para oír las comandas nuevas, tocá **"Activar sonido"** (**"Silenciar"** lo apaga). Se recuerda por dispositivo.
- **Qué vas a ver:** una tarjeta por pedido con su canal (**"Mesa"**, **"Take away"**, **"Vianda"**), el estado del pedido (**"Nuevo"**, **"Aceptado"**, **"En preparación"**), la hora y "hace N min" (o "recién"), y sus ítems con sus **"Nota"**. Un ítem agregado después se marca **"Agregado"**. Cuando entra una comanda: "Entró una comanda nueva." Sin trabajo: "Sin comandas" y "Las comandas nuevas van a entrar acá, en orden de llegada."
- **Reglas:** quien tiene sectores asignados solo ve y toca los suyos ([GU-PA-19](#gu-pa-19)); un plato sin sector cae en barra.
- **Si algo falla:** [CB-1](solucion-de-problemas.md#cb-1), [CB-2](solucion-de-problemas.md#cb-2), [CB-6](solucion-de-problemas.md#cb-6), [CB-9](solucion-de-problemas.md#cb-9).

<a id="gu-cb-2"></a>
### GU-CB-2 · Marcar ítems: Empezar y Listo
*Quién lo hace:* 🧑‍🍳 personal del bar (cocina / barra)
- **Para qué:** avisar en qué punto está cada plato.
- **Pasos:**
  1. En la tarjeta del pedido, tocá **"Empezar"** cuando arrancás un ítem (pasa de **"Pendiente"** a **"En preparación"**).
  2. Cuando está terminado, tocá el plato (todo el recuadro, con **"✓ Listo"**). Un ítem pendiente puede ir directo a "Listo". Si te equivocaste, tocá **"Deshacer"** abajo: está unos 8 segundos.
  3. Para marcar varios a la vez, usá **"Empezar todo"** (todos a "En preparación") o **"Todo listo"** ([GU-CB-3](#gu-cb-3)).
  4. Si un producto se terminó, tocá **"Se terminó"** debajo del plato (con el permiso "Marcar platos sin stock"): deja de ofrecerse por hoy, y también se puede deshacer.
- **Qué vas a ver:** el estado del ítem cambia (**"En preparación"**, **"Listo"**); un ítem que pasó del tiempo configurado (por defecto **20 minutos**) se marca **"Demorado"**; uno anulado, **"Anulado"**. Cuando **todos** los ítems no anulados de un pedido están listos, el pedido sale de la cola y aparece en "Listos para entregar" del mozo ([GU-MZ-15](#gu-mz-15)).
- **Ojo:** si otra pantalla ya movió el mismo ítem, no pasa nada visible: la cola en vivo ya muestra el estado nuevo.
- **Si algo falla:** [CB-3](solucion-de-problemas.md#cb-3), [CB-5](solucion-de-problemas.md#cb-5), [CB-7](solucion-de-problemas.md#cb-7), [CB-8](solucion-de-problemas.md#cb-8).

<a id="gu-cb-3"></a>
### GU-CB-3 · "Todo listo" de un pedido
*Quién lo hace:* 🧑‍🍳 personal del bar (cocina / barra)
- **Para qué:** cerrar de una vez un pedido cuando todo está terminado.
- **Pasos:**
  1. En la tarjeta del pedido, tocá **"Todo listo"**.
  2. No pregunta nada: si fue un error, tocá **"Deshacer"** abajo (unos 8 segundos) y cada ítem vuelve a como estaba.
- **Ojo:** con **"Todos"** elegido marca los ítems de todos los sectores que podés tocar; con un sector elegido, solo los de ese sector.
- **Qué vas a ver:** el pedido sale de la cola y aparece como listo para entregar.
- **Si algo falla:** [CB-4](solucion-de-problemas.md#cb-4), [CB-8](solucion-de-problemas.md#cb-8).

---

<a id="gu-panel-moverse"></a>
## Panel · Cómo moverse

<a id="gu-pa-1"></a>
### GU-PA-1 · Entrar al panel y moverse entre secciones
*Quién lo hace:* 👤 dueño desde el panel
- **Para qué:** llegar a cada pantalla de gestión.
- **Antes de empezar:** tener algún permiso de gestión (ver [GU-AC-3](#gu-ac-3)). Cada sección se ve solo con su permiso.
- **Pasos:**
  1. Ingresá ([GU-AC-1](#gu-ac-1)): `/panel` te lleva a la primera pestaña que podés ver.
  2. En la computadora, usá la **barra lateral**. En el celular, las 4 pestañas principales de la **barra de abajo** y **"Más"** (se abre **"Más secciones"**; **"Cerrar"** la cierra).
  3. Las secciones están agrupadas: **Hoy se trabaja** (Salón, Take away, Viandas, Venta rápida, Reservas, Pagos, Descuentos), **Carta y precios** (Carta, Promos, QR de la carta) y **Administración** (Quejas y reseñas, Usuarios, Roles, Auditoría). Algunas pestañas muestran un contador ("N para revisar").
  4. Las preferencias de avisos y **"Salir"** están al pie de la barra lateral (o en **"Más"**).
  5. Si podés usar más de un área, arriba está el selector **Panel · Mozo · Cocina** para pasar de una a otra. También está en Mozo y Cocina.
- **Qué vas a ver:** las secciones que tu rol permite. Sin ninguna: "Nada para mostrar todavía" y "Las secciones del panel se van a ir habilitando."
- **Ojo:** **Caja, Puntos, Clientes, Stock, Reportes** y **Configuración** todavía no tienen pantalla, por eso no aparecen en el menú ([AB-5](solucion-de-problemas.md#ab-5)).
- **Si algo falla:** [AC-3](solucion-de-problemas.md#ac-3), [AB-5](solucion-de-problemas.md#ab-5).

---

<a id="gu-panel-carta"></a>
## Panel · Carta

<a id="gu-pa-2"></a>
### GU-PA-2 · Crear categorías y platos
*Quién lo hace:* 👤 dueño desde el panel
- **Para qué:** armar la carta que ven los comensales.
- **Antes de empezar:** permiso para editar la carta ("Editar la carta y los precios"). Con solo "Ver la carta" la pantalla dice "Podés ver la carta. Para cambiarla hace falta el permiso de edición."
- **Pasos:**
  1. **Panel → Carta**. En **"Categorías"** escribí el **"Nombre de la categoría"** y tocá **"Crear categoría"** (Entradas, Platos, Postres…).
  2. En la categoría tocá **"Ver platos"** y luego **"Nuevo plato"**.
  3. Completá **"Nombre"**, **"Descripción"**, **"Precio en pesos"** (por ejemplo 1500 o 1.500,50), **"Categoría"**, **"Etiquetas"** (Sin TACC, Vegetariano, Clásico de la casa) y **"Se prepara en"** (el sector: cocina, parrilla o barra).
  4. Dejá marcado **"Activo (se muestra en la carta)"** y tocá **"Crear plato"**.
  5. Para ordenar, usá **"Subir"** / **"Bajar"**; para cambiar, **"Editar"**, **"Renombrar"**, **"Activar"**/**"Desactivar"**.
- **Qué vas a ver:** "Categoría creada." / "Plato creado." / "Plato guardado." Un plato o categoría inactivo dice **"Inactivo"** / **"Inactiva"** y deja de verse en la carta. Un plato sin sector dice **"Sin sector"**.
- **Reglas:** el precio debe ser mayor a cero y no superar $100.000.000. Un plato con ventas no se borra, se desactiva ("Este plato tiene ventas y no se puede borrar. Desactivalo y deja de verse en la carta."). Una categoría con platos no se borra. Un plato o categoría usado por una promo no se borra hasta sacarlo de la promo. Si dos personas editan lo mismo gana el último: "Alguien cambió esto mientras editabas; quedó tu versión."
- **Si algo falla:** [PA-1](solucion-de-problemas.md#pa-1), [PA-2](solucion-de-problemas.md#pa-2), [PA-3](solucion-de-problemas.md#pa-3), [PA-4](solucion-de-problemas.md#pa-4), [PA-8](solucion-de-problemas.md#pa-8), [CB-2](solucion-de-problemas.md#cb-2).

<a id="gu-pa-3"></a>
### GU-PA-3 · Marcar un plato agotado (y reponerlo)
*Quién lo hace:* 👤 dueño desde el panel
- **Para qué:** que el mozo y los comensales dejen de poder pedir lo que no hay.
- **Antes de empezar:** permiso "Marcar platos sin stock".
- **Pasos:**
  1. En **Panel → Carta**, tocá el interruptor del plato: queda agotado por hoy (vence solo al cierre del día del bar).
  2. Si no vuelve pronto, tocá **▾** al lado y elegí **"Hasta nuevo aviso"** (no vence nunca).
  3. Para reponerlo, tocá otra vez el interruptor.
- **Qué vas a ver:** "Marcado como agotado." / "Vuelve a estar disponible." El estado se lee como "Agotado hasta {hora}" o "Agotado hasta nuevo aviso". Los comensales lo ven con **"Agotado"**, y el mozo no puede cargarlo.
- **Si algo falla:** [PA-9](solucion-de-problemas.md#pa-9), [CO-8](solucion-de-problemas.md#co-8), [MZ-6](solucion-de-problemas.md#mz-6).

<a id="gu-pa-4"></a>
### GU-PA-4 · Variantes, adicionales y fotos
*Quién lo hace:* 👤 dueño desde el panel
- **Para qué:** ofrecer opciones (punto de cocción, guarnición) con o sin precio adicional, y mostrar una foto.
- **Pasos:**
  1. En el plato, tocá **"Variantes"** y **"Nuevo grupo"**: **"Nombre del grupo"**, **"Obligatorio"**, **"Mínimo"**, **"Máximo"** y **"Agregar grupo"**.
  2. En cada grupo, **"Agregar opción"**: **"Nombre de la opción"**, **"Precio adicional en pesos"** y **"Activa"**.
  3. Para la foto, en **"Foto"** tocá **"Subir foto"** (o **"Cambiar foto"**).
- **Qué vas a ver:** "Grupo creado.", "Opción creada." y "Foto actualizada."
- **Reglas:** el mínimo es 0 o más, el máximo es 1 o más y el mínimo no puede pasar al máximo. La foto es opcional (JPG, PNG o WebP, hasta 5 MB): sin foto también se pide.
- **Si algo falla:** [PA-6](solucion-de-problemas.md#pa-6), [PA-7](solucion-de-problemas.md#pa-7).

<a id="gu-pa-5"></a>
### GU-PA-5 · Aumento masivo de precios
*Quién lo hace:* 👤 dueño desde el panel
- **Para qué:** subir o bajar muchos precios con un porcentaje.
- **Pasos:**
  1. **Panel → Carta → "Aumento masivo"**.
  2. Escribí el **"Porcentaje"** (entre -90 y 100, con hasta dos decimales; por ejemplo 12 o 7,5) y elegí **"A qué se aplica"** (**"Toda la carta"** o una categoría).
  3. Tocá **"Ver vista previa"** y revisá la tabla **"Plato"**, **"Antes"**, **"Después"** (**"Así quedarían los precios"**).
  4. Si está bien, tocá **"Aplicar aumento"**.
- **Qué vas a ver:** "Listo: se actualizaron N precios."
- **Reglas:** el redondeo es al múltiplo de $10 más cercano (un porcentaje chico puede no mover nada: "Ningún precio cambia con ese porcentaje."). Los pedidos ya cargados **no cambian** de precio. Cada cambio de precio queda en Auditoría.
- **Si algo falla:** [PA-5](solucion-de-problemas.md#pa-5).

---

<a id="gu-panel-salon-y-qr"></a>
## Panel · Salón y QR

<a id="gu-pa-6"></a>
### GU-PA-6 · Crear mesas y sectores del salón
*Quién lo hace:* 👤 dueño desde el panel
- **Para qué:** definir qué mesas existen y en qué sector están.
- **Antes de empezar:** permiso de configuración para editar; sin él el Salón es de solo lectura ("Podés ver las mesas, pero solo quien administra el local puede modificarlas.").
- **Pasos:**
  1. **Panel → Salón → "Sectores"** (opcionales): tocá **"Agregar sector"** y escribí el **"Nombre del sector"**.
  2. En **"Mesas"**, tocá **"Crear mesas"**, escribí **"Mesa o rango (ej.: 5 o 1-15)"** y elegí el **"Sector"**.
  3. Para cambiar algo, tocá la mesa o el sector: se abre un panel con sus datos y **"Guardar"**. Ahí también está **"Desactivar"** (vuelve con **"Activar"**) y **"Eliminar"** (pide confirmar).
- **Qué vas a ver:** "Sector agregado.", "Mesas creadas.", "Mesa actualizada.", "Mesa activada." / "Mesa desactivada." Cada mesa dice **"Libre"**, **"Ocupada"** o **"Inactiva"**.
- **Reglas:** el número de mesa es un entero entre 1 y 999 y no se repite. Una mesa **inactiva** no se abre ni se imprime. Un sector inactivo no se puede asignar.
- **Si algo falla:** [PA-10](solucion-de-problemas.md#pa-10), [MZ-1](solucion-de-problemas.md#mz-1), [AB-1](solucion-de-problemas.md#ab-1).

<a id="gu-pa-7"></a>
### GU-PA-7 · Imprimir los QR de las mesas y el QR de la carta
*Quién lo hace:* 👤 dueño desde el panel
- **Para qué:** tener el QR pegado en cada mesa y uno general para la puerta.
- **Pasos:**
  1. **Panel → Salón → "Hoja de QR" → "Imprimir hoja de QR"**: una tarjeta por **mesa activa**, con "Escaneá para ver la carta o unirte a la mesa". Imprimila y pegá cada QR en su mesa.
  2. Para el QR general: **Panel → QR de la carta**. Se ve el QR con su dirección (**"Copiar"**); tocá **"Imprimir"** o **"Descargar"** (imagen) y ponelo en las mesas y en la puerta ("Escaneá para ver la carta").
- **Qué vas a ver:** la hoja lista para imprimir. Sin mesas activas: "No hay mesas activas para imprimir."
- **Ojo:** imprimí los QR **desde el entorno de producción**: cada entorno tiene sus propios identificadores de mesa, y un QR de otro entorno dice "Mesa no encontrada".
- **Si algo falla:** [PA-11](solucion-de-problemas.md#pa-11), [CO-1](solucion-de-problemas.md#co-1).

---

<a id="gu-panel-take-away"></a>
## Panel · Take-away

<a id="gu-pa-8"></a>
### GU-PA-8 · Atender los pedidos de take away
*Quién lo hace:* 👤 dueño desde el panel (o 🧑‍🍳 personal con el permiso "Cancelar pedidos")
- **Para qué:** aceptar, entregar y cobrar (o rechazar) los pedidos para llevar.
- **Antes de empezar:** para ver la cola, "Ver pedidos"; para actuar, "Cancelar pedidos". Sin ese permiso: "Solo lectura: pedíle permiso al dueño".
- **Pasos:**
  1. **Panel → Take away** ("Pedidos take away"). Se elige el estado en las solapas (**"Listos"**, **"Recibidos"**, **"Aceptados"**…), cada una con su cantidad.
  2. Para oír los pedidos nuevos, tocá **"Activar aviso sonoro"** (**"Silenciar aviso"** lo apaga).
  3. En un pedido **"Recibido"**, tocá **"Aceptar"** (pasa a cocina) o, en el menú **"⋯"**, **"Rechazar"**.
  4. Cuando está **"Listo"** y el cliente lo retira: si pagó online, tocá **"Entregar"**; si paga al retirar, **"Cobrar efectivo"** o **"Cobrar transf."** (entrega y cobra).
  5. Para rechazar, elegí el motivo (**"Sin stock"**, **"Cocina saturada"**, **"Estamos por cerrar"** u **"Otro"**) y tocá **"Confirmar rechazo"** (o **"Volver"**).
- **Qué vas a ver:** "Pedido aceptado", "Pedido entregado" o "Pedido rechazado". Cada tarjeta muestra nombre, teléfono, "Retiro: …", ítems con "Nota:", **"Total: …"** y **"Pagado online"** si corresponde. Rechazar un pedido pagado online avisa "El pedido ya está pagado: se devuelve el total por Mercado Pago." y devuelve el total una sola vez.
- **Reglas:** los pedidos con pago online entran a esta cola **cuando el pago se aprueba**. Cada 15 minutos, los pedidos que nadie retiró antes del cierre pasan a **"Para revisar"** ("No se retiró al cierre: revisalo."): entregalos o rechazalos con motivo.
- **Si algo falla:** [PA-13](solucion-de-problemas.md#pa-13), [PA-14](solucion-de-problemas.md#pa-14), [PA-15](solucion-de-problemas.md#pa-15), [CO-28](solucion-de-problemas.md#co-28), [MP-1](solucion-de-problemas.md#mp-1).

<a id="gu-pa-9"></a>
### GU-PA-9 · Configurar el take away: horario, tiempos y pausa
*Quién lo hace:* 👤 dueño desde el panel
- **Para qué:** definir cuándo se reciben pedidos y cuánto demoran, o pausarlos.
- **Antes de empezar:** para configurar hace falta el permiso "Cambiar la configuración"; para pausar, el de gestionar pedidos.
- **Pasos:**
  1. **Panel → Take away → "Configurar"**.
  2. Cargá **"Minutos de preparación"** y **"Minutos de anticipación mínima"** (enteros de 1 a 240).
  3. En **"Horario de take away"**, agregá una franja en cada día que se atiende (el día sin franjas dice "Cerrado"), completá desde y hasta (HH:MM) y, si sobra una, quitala. Una franja puede terminar después de medianoche ("termina al día siguiente"); hay un máximo de 50 franjas.
  4. Tocá **"Guardar"**.
  5. Para pausar, en **Panel → Take away** tocá **"Pausar"**; para volver, **"Reanudar"**.
- **Qué vas a ver:** "Configuración guardada." El cartel dice "Take away activo." o "Take away pausado: no se reciben pedidos." Los clientes ven "Take away cerrado por ahora. Volvé a intentar en el horario de atención." o "Take away en pausa por el momento. Probá de nuevo en un rato."
- **Reglas:** **sin horario cargado el take away está cerrado.** Ambos cambios quedan en Auditoría.
- **Si algo falla:** [PA-12](solucion-de-problemas.md#pa-12), [CO-26](solucion-de-problemas.md#co-26), [CO-27](solucion-de-problemas.md#co-27).

---

<a id="gu-panel-reservas"></a>
## Panel · Reservas

Tiene tres solapas, **"Agenda"**, **"Mes"** y **"Configuración"**, y el botón **"Nueva reserva"**. Hace falta el permiso "Gestionar reservas".

<a id="gu-pa-10"></a>
### GU-PA-10 · Ver la agenda y gestionar una reserva
*Quién lo hace:* 👤 dueño desde el panel
- **Para qué:** ver quién reserva cada noche y marcar llegadas o cancelaciones.
- **Pasos:**
  1. **Panel → Reservas → "Agenda"**. Elegí el **"Día"** (con **"Día anterior"**, **"Día siguiente"** u **"Hoy"**).
  2. Arriba se lee "Se reserva de {desde} a {hasta}", "N de M mesas ocupadas" y "N libres".
  3. En cada reserva: **"Llegó"** cuando el cliente llegó. En el menú **"⋯"**: llamar por teléfono, **"No se presentó"** si no vino (solo después de la hora) o **"Cancelar reserva"** (confirmá con **"Sí, cancelar"** o **"No, volver"**).
- **Qué vas a ver:** el estado de cada reserva (**"Pendiente"**, **"Confirmada"**, **"Cancelada"**, **"Llegó"**, **"No se presentó"**) con sus observaciones. Al actuar: "Llegada marcada.", "Marcada como no presentada. Se liberó el lugar." o "Reserva cancelada. Se liberó el lugar." Sin reservas: "No hay reservas para este día."
- **Si algo falla:** [PA-16b](solucion-de-problemas.md#pa-16b), [CO-24](solucion-de-problemas.md#co-24), [CO-25](solucion-de-problemas.md#co-25).

<a id="gu-pa-11"></a>
### GU-PA-11 · Cargar una reserva telefónica
*Quién lo hace:* 👤 dueño desde el panel
- **Para qué:** registrar una reserva que llegó por teléfono, con las mismas reglas que la online.
- **Pasos:**
  1. **Panel → Reservas → "Nueva reserva"**.
  2. Elegí **"Fecha"**, **"Hora"** y **"Personas"**: se muestra "Hay lugar" o "Sin lugar para N esa noche".
  3. Completá **"Nombre"**, **"Teléfono"** y **"Observaciones (opcional)"**.
  4. Tocá **"Cargar reserva"**.
- **Qué vas a ver:** "Reserva cargada." Si no hay cupo, "Noches cercanas con lugar para ese grupo" con **"Elegir"**.
- **Si algo falla:** [PA-16b](solucion-de-problemas.md#pa-16b), [CO-20](solucion-de-problemas.md#co-20).

<a id="gu-pa-12"></a>
### GU-PA-12 · Ajustar el horario y el cupo de reservas
*Quién lo hace:* 👤 dueño desde el panel
- **Para qué:** definir la ventana horaria, cuántas mesas se reservan por noche y las reglas de tolerancia.
- **Pasos:**
  1. **Panel → Reservas → "Configuración"**.
  2. En **"Horario para reservar"** cargá **"Desde"** y **"Hasta"** (una sola ventana para todos los días; se puede reservar a cualquier minuto entre ambos, inclusive).
  3. En **"Cupo por noche"**: **"Mesas para reservas"** (1 a 200) y **"Personas por mesa"** (1 a 20; con 2, un grupo de 3 ocupa 2 mesas).
  4. En **"Ajustes"**: **"Tolerancia de llegada (minutos)"** (1 a 240), **"Se reserva hasta (días hacia adelante)"** (1 a 365) y **"Reservas activas por teléfono"** (1 a 20).
  5. Tocá **"Guardar horario y ajustes"**.
- **Qué vas a ver:** "Horario y ajustes guardados."
- **Reglas:** no se puede bajar el cupo ni achicar el horario dejando reservas vigentes afuera: primero hay que cancelarlas.
- **Si algo falla:** [PA-16](solucion-de-problemas.md#pa-16), [PA-16b](solucion-de-problemas.md#pa-16b), [CO-21](solucion-de-problemas.md#co-21).

---

<a id="gu-panel-viandas"></a>
## Panel · Viandas

<a id="gu-pa-13"></a>
### GU-PA-13 · Preparar y entregar las viandas del día
*Quién lo hace:* 👤 dueño desde el panel (o 🧑‍🍳 personal con permiso de pedidos)
- **Para qué:** saber cuántas viandas cocinar y entregarlas.
- **Pasos:**
  1. **Panel → Viandas**. Elegí el día con **"Día anterior"**, **"Día siguiente"** o **"Ir a hoy"**.
  2. En **"Para cocinar"** se ve el total por plato y guarnición.
  3. En **"Lista del día"**, cuando la vianda esté lista, tocá **"Listo"**; al entregarla, **"Entregar"** (si pagó online) o **"Entregar y cobrar"** (elegí **"¿Cómo se cobró?"**: **"Efectivo"** o **"Transferencia"**).
  4. Para cancelar un pedido, menú **"⋯"** → **"Cancelar pedido"**, escribí el **"Motivo de la cancelación"** y **"Confirmar cancelación"** (o **"Volver"**).
- **Qué vas a ver:** el estado de cada pedido (**"Aceptado"**, **"Listo para retirar"**, **"Entregado"**, **"Cancelado"**) con "Pagado online" o "Al retirar · Cobrado / No cobrado". Sin pedidos: "No hay pedidos para este día."
- **Si algo falla:** [PA-17](solucion-de-problemas.md#pa-17), [PA-15](solucion-de-problemas.md#pa-15), [CO-32](solucion-de-problemas.md#co-32).

<a id="gu-pa-14"></a>
### GU-PA-14 · Cargar el menú y el horario de viandas
*Quién lo hace:* 👤 dueño desde el panel
- **Para qué:** publicar los platos de cada día, con cupo y guarniciones, y fijar el retiro y el cierre.
- **Pasos:**
  1. **Panel → Viandas → "Menú y horario"** (**"Menú de viandas"**). Navegá con **"Semana anterior"**, **"Semana siguiente"** o **"Ir a hoy"** y tocá el día para abrirlo.
  2. Tocá **"Agregar plato"**: **"Nombre"**, **"Descripción (opcional)"**, **"Precio (en pesos)"**, **"Cupo (viandas)"** y **"Guarniciones permitidas"** (**"Agregar guarnición"**). Guardá con **"Agregar plato"** (o **"Guardar plato"** al editar).
  3. Para repetir un día, abrilo, tocá **"Copiar a…"**, elegí el otro día y **"Copiar"** (copia los platos, sin pedidos).
  4. Para el horario, en la solapa **"Horario"** cargá **"Hora de cierre de pedidos"**, **"Retiro desde"** y **"Retiro hasta"** y tocá **"Guardar horario"**.
- **Qué vas a ver:** "Plato agregado.", "Plato guardado.", "Menú copiado al …" y "Horario guardado." Cada plato muestra "Cupo: N · M pedidas" y sus guarniciones. Un día pasado es de solo lectura.
- **Reglas:** el cupo va de 1 a 500 por plato y no puede bajar de lo ya pedido; un plato con pedidos no se quita; el nombre no se repite el mismo día; el cierre es anterior al retiro. El horario vale para todos los días: hasta que lo cambies rige retiro de 12:00 a 14:00 y cierre a las 11:00. Cambiar el precio de un plato no cambia los pedidos ya hechos.
- **Si algo falla:** [PA-17](solucion-de-problemas.md#pa-17), [CO-32](solucion-de-problemas.md#co-32).

---

<a id="gu-panel-promos-y-descuentos"></a>
## Panel · Promos y descuentos

<a id="gu-pa-15"></a>
### GU-PA-15 · Crear y administrar promos
*Quién lo hace:* 👤 dueño desde el panel
- **Para qué:** armar descuentos automáticos por día, horario y producto que se aplican en las comandas de las mesas.
- **Antes de empezar:** permiso "Gestionar promos". Las promos **solo** se aplican a lo que se carga en las mesas (nunca a take away ni viandas).
- **Pasos:**
  1. **Panel → Promos → "Nueva promo"**.
  2. Completá **"Nombre"** (hasta 80 caracteres) y **"Tipo de promo"**: **"Porcentaje"**, **"Monto fijo"** o **"2x1 (la 2.ª sale gratis)"** (de cada 2 unidades del mismo producto, la segunda sale gratis).
  3. En **"A qué se aplica"** elegí **"Productos"**, **"Categorías"** o **"Toda la cuenta"**.
  4. Cargá **"Vigente desde"**, **"Vigente hasta"**, **"Días de la semana"**, **"Desde las"** / **"Hasta las"** y, si querés, en **"Más opciones"** el **"Límite de unidades bonificadas"** (vacío = sin tope).
  5. Tocá **"Ver vista previa"** para ver **"Así quedarían los precios"** y, si está bien, **"Guardar y activar"**. En un 2x1, la vista previa lo dice con frases: "Pide 1 → paga $ X (sin promo todavía)" y "Pide 2 → paga $ X en vez de $ Y: la 2.ª sale gratis".
  6. Después, en la lista, usá **"Pausar"** / **"Reanudar"**. Tocá el nombre para editarla; al final de ese panel están **"Dar por vencida"** y **"Borrar"**. Las vencidas se abren con **"Vencidas"**, abajo.
- **Qué vas a ver:** "Listo, la promo quedó guardada y activa." y, según la acción, "La promo quedó pausada.", "La promo volvió a estar activa.", "La promo quedó vencida." o "La promo quedó borrada." Cada promo muestra su vigencia, horario y "N unidades bonificadas".
- **Reglas:** guardar activa la promo al instante. No se acumulan entre sí (gana la de mayor beneficio). El horario no cruza la medianoche (para una franja de madrugada, cargá dos promos). Una promo vencida no se reactiva ni se edita. Cambiar o borrar una promo no modifica lo ya cargado en las mesas.
- **Si algo falla:** [PA-18](solucion-de-problemas.md#pa-18), [PA-19](solucion-de-problemas.md#pa-19), [PA-3](solucion-de-problemas.md#pa-3).

<a id="gu-pa-16"></a>
### GU-PA-16 · Aprobar descuentos y fijar límites por rol
*Quién lo hace:* 👤 dueño desde el panel
- **Para qué:** controlar los descuentos que superan el tope del rol de quien los carga.
- **Antes de empezar:** permiso "Autorizar y aprobar descuentos".
- **Pasos:**
  1. **Panel → Descuentos → "Para aprobar"**: cada descuento muestra mesa, quién lo cargó, quién lo autorizó, motivo y cuánto descuenta.
  2. Tocá **"Aprobar"**, o **"Rechazar"** y después **"Confirmar rechazo"** (con **"Motivo del rechazo (opcional)"**; **"Volver"** si cambiás de idea).
  3. Para fijar los topes, en la solapa **"Límites"** prendé **"Pedir aprobación a los descuentos que superen el límite"**, cargá **"Máximo en %"** y **"Máximo en $"** por rol y tocá **"Guardar límites"**.
- **Qué vas a ver:** "Descuento aprobado.", "Descuento rechazado." y "Límites guardados." Sin pendientes: "No hay descuentos esperando aprobación." El dueño recibe un aviso "Descuento para aprobar" cuando llega uno.
- **Reglas:** el límite **viene apagado**: mientras no lo prendas, ningún descuento necesita aprobación. Un descuento pendiente no resta hasta que se aprueba. Quienes pueden aprobar no tienen límite; un rol sin tope ("Sin tope") tampoco.
- **Si algo falla:** [PA-20](solucion-de-problemas.md#pa-20), [MZ-11](solucion-de-problemas.md#mz-11).

---

<a id="gu-panel-pagos"></a>
## Panel · Pagos

<a id="gu-pa-17"></a>
### GU-PA-17 · Buscar un pago y devolverlo
*Quién lo hace:* 👤 dueño desde el panel
- **Para qué:** devolver plata (total o parcial) de un pago cobrado.
- **Antes de empezar:** permiso "Devolver pagos".
- **Pasos:**
  1. **Panel → Pagos**. Buscá con **"Buscar por cliente o monto"** (por ejemplo "María" o "12000"); **"Solo en revisión"** filtra los pagos con problemas ([GU-PA-18](#gu-pa-18)).
  2. Tocá el pago para abrirlo y después **"Devolver"**.
  3. Escribí el **"Monto a devolver"** (hasta lo que quede) o tocá **"Devolver todo"**.
  4. Elegí el **"Motivo de la devolución"** (**"Plato frío o mal hecho"**, **"Sin stock"**, **"Cobro equivocado"**, **"Pedido cancelado"** u **"Otro"**).
  5. Tocá **"Confirmar devolución"** (o **"Volver"**).
- **Qué vas a ver:** "Devolución registrada." y, en el pago, **"Devuelto: $X"** con cada devolución y su estado. Un pago manual queda devuelto al instante (se da el dinero en mano); uno de Mercado Pago queda **"Pendiente"** hasta que Mercado Pago lo confirma. Con permiso de registrar cobros, también aparece **"Reimprimir recibo"**.
- **Reglas:** lo devuelto nunca supera lo cobrado; las devoluciones pendientes reservan su monto. Esta es también la salida cuando se anuló un ítem ya cobrado.
- **Si algo falla:** [PA-21](solucion-de-problemas.md#pa-21), [PA-23](solucion-de-problemas.md#pa-23), [MP-9](solucion-de-problemas.md#mp-9).

<a id="gu-pa-18"></a>
### GU-PA-18 · Resolver un pago "en revisión"
*Quién lo hace:* 👤 dueño desde el panel
- **Para qué:** cerrar los avisos sobre pagos que no coinciden con lo esperado.
- **Pasos:**
  1. **Panel → Pagos** (los que están en revisión van primero; podés usar **"Solo en revisión"**). Cada uno dice "En revisión:" con una frase que explica qué hacer.
  2. Tocá el pago para abrirlo. Abrí **"Detalle técnico"** si necesitás el id de Mercado Pago.
  3. Hacé lo que dice la frase (devolver lo que sobra, revisar en Mercado Pago).
  4. Tocá **"Marcar como solucionado"**, escribí **"¿Cómo se solucionó? (motivo corto)"** (por ejemplo "Devolví el pago repetido") y **"Confirmar"**.
- **Qué vas a ver:** "Revisión resuelta." Devolver **no** limpia la marca: se resuelve aparte.
- **Si algo falla:** [PA-22](solucion-de-problemas.md#pa-22), [MP-8](solucion-de-problemas.md#mp-8), [MP-1](solucion-de-problemas.md#mp-1).

---

<a id="gu-panel-usuarios-y-roles"></a>
## Panel · Usuarios y roles

<a id="gu-pa-19"></a>
### GU-PA-19 · Invitar y administrar al personal
*Quién lo hace:* 👤 dueño desde el panel
- **Para qué:** dar acceso a una persona nueva, cambiarle el rol o quitárselo.
- **Antes de empezar:** permiso "Gestionar personal y roles". No podés modificar tu propia membresía, ni a alguien con más permisos que vos, ni dar permisos que no tenés.
- **Pasos:**
  1. **Panel → Usuarios → "Nuevo usuario"**: **"Email"**, **"Rol"** y, si hace falta, **"Permisos extra (además de los del rol)"**. Tocá **"Invitar"**.
  2. Para cambiar a alguien, tocá su fila, ajustá **"Rol"**, **"Sectores que prepara"** (sin ninguno marcado, prepara en todos) o **"Permisos extra"** y tocá **"Guardar"** una sola vez.
  3. Para quitar el acceso, en el mismo panel, **"Desactivar"** (**"Sí, desactivar"**) o, si todavía no ingresó, **"Revocar invitación"** (**"Sí, revocar"**). Para volver a darlo, **"Reactivar"**.
- **Qué vas a ver:** "Listo. Cuando ingrese con ese email, queda con acceso." y, según la acción, "Cambios guardados.", "Cuenta desactivada.", "Cuenta reactivada." o "Invitación revocada." Los estados son **"Invitada"**, **"Activa"** y **"Desactivada"**.
- **Reglas:** la invitación se activa solo cuando la persona ingresa con **ese mismo email verificado**. Siempre tiene que quedar **al menos un dueño activo**: para cambiar de dueño, primero invitá al nuevo, esperá a que figure "Activa" y recién después cambiá al anterior. Desactivar corta el acceso en la próxima acción de esa persona.
- **Si algo falla:** [PA-24](solucion-de-problemas.md#pa-24), [PA-25](solucion-de-problemas.md#pa-25), [AC-4](solucion-de-problemas.md#ac-4), [AC-5](solucion-de-problemas.md#ac-5), [CB-8](solucion-de-problemas.md#cb-8).

<a id="gu-pa-20"></a>
### GU-PA-20 · Crear y editar roles
*Quién lo hace:* 👤 dueño desde el panel
- **Para qué:** definir qué puede hacer cada tipo de personal.
- **Pasos:**
  1. **Panel → Roles**. Cada rol muestra "N permisos"; el **Dueño** figura **"De sistema"** y no se edita.
  2. Para crear uno, tocá **"Nuevo rol"** y completá **"Clave"** (minúsculas, números, guion o guion bajo; por ejemplo "barra"), **"Nombre"** y marcá los **"Permisos"**. Tocá **"Crear rol"**.
  3. Para cambiar uno existente, tocalo → ajustá los permisos → **"Guardar"**.
- **Qué vas a ver:** "Rol creado." o "Rol actualizado." Los permisos se listan con su nombre, por ejemplo "Preparar comandas", "Abrir mesas" o "Autorizar y aprobar descuentos".
- **Reglas:** el nombre visible es único (sin importar mayúsculas ni espacios) y no puede repetir uno de sistema. Algunos permisos de la lista (cupones, caja, puntos, reportes, configuración) todavía no tienen pantalla: no hacen nada.
- **Si algo falla:** [PA-26](solucion-de-problemas.md#pa-26), [PA-8](solucion-de-problemas.md#pa-8), [AB-5](solucion-de-problemas.md#ab-5).

---

<a id="gu-panel-auditoria"></a>
## Panel · Auditoría

<a id="gu-pa-21"></a>
### GU-PA-21 · Consultar la Auditoría
*Quién lo hace:* 👤 dueño desde el panel
- **Para qué:** saber qué se hizo, quién y cuándo (cambios de precio, cobros, anulaciones, descuentos, accesos).
- **Antes de empezar:** permiso "Ver la auditoría".
- **Pasos:**
  1. **Panel → Auditoría**.
  2. Acotá por **"Desde"**, **"Hasta"**, usuario, acción y entidad (en el celular, con **"Filtros"**). **"Limpiar filtros"** los saca.
  3. Cada fila dice qué se hizo, quién y cuándo.
  4. Tocá una fila para ver el detalle: motivo, quién autorizó y el cambio (**"Antes"** / **"Después"**).
  5. Para ver más, **"Cargar más"**.
- **Qué vas a ver:** una línea por hecho ("Cambió un precio", "Anuló un ítem de un pedido", "Registró un pago manual", "Aplicó un descuento"…). Al final: "No hay más registros."
- **Reglas:** los registros **no se pueden editar ni borrar**. Cada anulación, descuento, devolución y cierre con saldo deja su motivo acá.
- **Si algo falla:** [PA-27](solucion-de-problemas.md#pa-27).

---

<a id="gu-panel-opiniones"></a>
## Panel · Quejas y reseñas

<a id="gu-pa-22"></a>
### GU-PA-22 · Leer las quejas y reseñas
*Quién lo hace:* 👤 dueño desde el panel
- **Para qué:** ver lo que escribieron los comensales.
- **Antes de empezar:** permiso "Ver reportes" (de entrada, solo el dueño).
- **Pasos:**
  1. **Panel → Quejas y reseñas**. Las más nuevas van arriba.
  2. Para ver más, **"Cargar más"**.
- **Qué vas a ver:** el día y el texto de cada mensaje. No se puede saber quién lo escribió.

---

<a id="gu-acceso-y-sesion"></a>
## Acceso y sesión

<a id="gu-ac-1"></a>
### GU-AC-1 · Ingresar
*Quién lo hace:* 🧑‍🍳 personal del bar / 👤 dueño desde el panel
- **Para qué:** entrar a Mozo, Cocina o Panel con tu cuenta.
- **Antes de empezar:** que el dueño te haya invitado con tu email ([GU-PA-19](#gu-pa-19)).
- **Pasos:**
  1. Abrí `/ingresar` (o cualquier pantalla de personal: si no tenés sesión, "Tenés que ingresar" con el botón **"Ingresar"**).
  2. En **"Ingresá al bar"** entrá con tu cuenta de Google o pedí un código por email ("Entrá con tu cuenta de Google o pedí un código por email.").
  3. Esperá: "Verificando tu acceso…" y "Te estamos llevando a tu sección…".
- **Qué vas a ver:** tu pantalla de trabajo (ver [GU-AC-3](#gu-ac-3)).
- **Si algo falla:** [AC-1](solucion-de-problemas.md#ac-1), [AC-2](solucion-de-problemas.md#ac-2), [AC-4](solucion-de-problemas.md#ac-4).

<a id="gu-ac-2"></a>
### GU-AC-2 · Salir
*Quién lo hace:* 🧑‍🍳 personal del bar / 👤 dueño desde el panel / 🙋 comensal con cuenta
- **Para qué:** cerrar tu sesión, por ejemplo en un celular compartido.
- **Pasos:** tocá **"Salir"** (arriba en Mozo y Cocina; al pie de la barra lateral o en **"Más"** en el Panel; en **Mi cuenta** para el comensal).
- **Qué vas a ver:** vuelve la invitación a ingresar.
- **Ojo:** la sesión vive en cada navegador: salir en un celular no cierra la de otro.
- **Si algo falla:** [AC-6](solucion-de-problemas.md#ac-6).

<a id="gu-ac-3"></a>
### GU-AC-3 · A dónde te lleva la app y qué ves según tu rol
*Quién lo hace:* 🧑‍🍳 personal del bar / 👤 dueño desde el panel
- **Para qué:** entender por qué ves una pantalla y no otra.
- **Cómo funciona:** al ingresar, la app te lleva al **Panel** si tenés algún permiso de gestión (usuarios, configuración, carta, promos, reservas…); si no, a **Mozo** (permiso "Abrir mesas"); si no, a **Cocina** (permiso "Preparar comandas"); si no sos personal, al inicio del comensal.
- **Qué vas a ver sin permiso:** "Esta sección no es para tu cuenta" — "Todavía no sos parte del personal o tu rol no incluye esta sección. Si es un error, avisale al dueño." con **"Volver al inicio"**. Dentro de una pantalla, "Solo lectura: pedíle permiso al dueño" o "No tenés permiso para esto".
- **Si algo falla:** el dueño revisa **Panel → Usuarios** ([GU-PA-19](#gu-pa-19)): [AC-3](solucion-de-problemas.md#ac-3), [AC-5](solucion-de-problemas.md#ac-5).

---

<a id="gu-conexion"></a>
## App instalada y avisos

<a id="gu-cx-1"></a>
### GU-CX-1 · Qué pasa si se corta internet
*Quién lo hace:* 🧑‍🍳 personal del bar
- **Para qué:** saber cuándo lo que tocás no se está guardando.
- **Qué vas a ver:** en Mozo, Cocina y Panel, una franja: **"Sin conexión"** — "Los cambios no se están guardando. Revisá el wifi o los datos." Para el comensal, la carta dice "Sin conexión: los precios pueden no estar al día." o "No pudimos traer la carta. Revisá tu conexión y probá de nuevo." con **"Reintentar"**.
- **Pasos:**
  1. Revisá el wifi o los datos.
  2. Mientras no vuelva, no des por guardado lo que tocaste y anotá a mano lo importante (el salón pasa a papel).
  3. Cuando vuelve, la franja desaparece sola. Si una comanda quedó sin confirmar, **"Reintentar envío"** no la duplica ([GU-MZ-4](#gu-mz-4)).
- **Ojo:** la app **no tiene modo offline**: las páginas y los datos siempre van por internet.
- **Si algo falla:** [CX-1](solucion-de-problemas.md#cx-1), [CO-7](solucion-de-problemas.md#co-7), [MZ-7](solucion-de-problemas.md#mz-7).

<a id="gu-cx-2"></a>
### GU-CX-2 · Instalar la app en el celular
*Quién lo hace:* 🙋 comensal / 🧑‍🍳 personal del bar
- **Para qué:** abrir La Cautiva como una app, desde un ícono de la pantalla de inicio.
- **Pasos:**
  1. Abrí el sitio en el navegador del celular.
  2. Usá la opción del navegador para **agregar a la pantalla de inicio** (en iPhone, desde el botón **Compartir** del navegador).
  3. Abrí la app desde el ícono nuevo.
- **Qué vas a ver:** La Cautiva en pantalla completa, con su ícono y sus colores.
- **Ojo:** la app instalada guarda solo los **archivos** (íconos, estilos); las páginas y los datos van siempre por internet. Un cambio de marca puede tardar en llegar: cerrá la app del todo y abrila de nuevo.
- **Si algo falla:** [CX-2](solucion-de-problemas.md#cx-2).

<a id="gu-cx-3"></a>
### GU-CX-3 · Activar los avisos en este dispositivo
*Quién lo hace:* 👤 dueño desde el panel (y 🙋 comensal para el recordatorio de reserva: [GU-CO-16](#gu-co-16))
- **Para qué:** recibir avisos en el celular (por ejemplo, "Descuento para aprobar").
- **Antes de empezar:** en iPhone, agregá primero la app a la pantalla de inicio y abrila desde ahí. En el Panel, las preferencias están al pie de la barra lateral o en **"Más"**.
- **Pasos:**
  1. En **"Avisos"** (o **"Administrar avisos"**), tocá **"Activar avisos"** y aceptá el permiso del navegador.
  2. En **"Cómo querés recibirlos"** dejá tildado **"Notificaciones en el dispositivo"**.
  3. Para apagarlos, **"Desactivar avisos"**.
- **Qué vas a ver:** "Listo, este dispositivo ya recibe avisos." (o "Listo, este dispositivo dejó de recibir avisos.") y "Preferencias guardadas."
- **Reglas:** un fallo de avisos nunca impide confirmar un pago ni cargar un pedido: los avisos son una ayuda, no la fuente de verdad.
- **Si algo falla:** [CX-3](solucion-de-problemas.md#cx-3), [CX-4](solucion-de-problemas.md#cx-4).

---

<a id="gu-quien-mantiene-la-app"></a>
## Quien mantiene la app

Todo lo de esta sección es 🛠️ **quien mantiene la app**: variables de entorno, deploys, Convex, Clerk y Mercado Pago. No se duplica acá.

<a id="gu-dv-1"></a>
### GU-DV-1 · Dónde está lo técnico
*Quién lo hace:* 🛠️ quien mantiene la app
- **Para qué:** encontrar rápido la referencia correcta.
- **Pasos:**
  1. Para variables, entornos (desarrollo, staging, producción), instalación local y credenciales de prueba, leé [entornos.md](entornos.md).
  2. Para dar de alta al primer dueño de un deployment nuevo, ver [DV-13](solucion-de-problemas.md#dv-13).
  3. Para fallas de deploy, Convex, Clerk, Mercado Pago, webhook o avisos push, usá [Quien mantiene la app](solucion-de-problemas.md#quien-mantiene-la-app) y [Mercado Pago](solucion-de-problemas.md#mercado-pago) del manual.
- **Qué vas a ver:** cada caso con su causa y sus pasos.
- **Reglas:** los valores secretos van en `.env.local`, Netlify o `npx convex env set`: **nunca** en chats ni documentos.
- **Si algo falla:** [DV-1](solucion-de-problemas.md#dv-1), [DV-8](solucion-de-problemas.md#dv-8).

---

<a id="gu-glosario"></a>
## Glosario

| Palabra | Qué significa |
| --- | --- |
| **Mesa abierta / sesión de mesa** | Lo que dura una sentada: desde que el mozo abre la mesa hasta que la cierra |
| **Pedido de ingreso** | El pedido de un celular para entrar a una mesa abierta; el mozo lo acepta o lo rechaza (vence a los 10 minutos) |
| **Acceso de mesa / dispositivo** | La credencial que recibe un celular al entrar a una mesa; vence cuando se cierra la mesa |
| **Comanda** | El pedido de una mesa, cargado por el mozo y enviado a cocina y barra |
| **Ítem** | Cada plato o bebida de un pedido, con su propio estado (Pendiente, En preparación, Listo, Entregado) |
| **A nombre de / De todos** | A quién va cada ítem: a una o varias personas de la mesa, o a todos (se reparte en partes iguales) |
| **Pedidos (sección)** | En Mi mesa, la lista de todo lo pedido donde cada comensal marca quién pidió cada cosa |
| **Llamado** | El aviso de una mesa al mozo, con un motivo (se contesta con "Voy") |
| **Quieren pagar** | El pedido de un comensal para pagar con efectivo o tarjeta; el mozo cobra y toca "Cobrado" |
| **Partes iguales** | Dividir la cuenta entre N personas; queda fija una vez que alguien paga una parte |
| **Propina** | Monto opcional que se registra aparte de la cuenta (no baja el saldo) |
| **Saldo / Falta** | Lo que todavía no se pagó de la mesa |
| **En proceso / Reservado** | Monto que otro pago tiene tomado hasta que se apruebe, se cancele o venza |
| **Descuento pendiente de aprobación** | Un descuento que superó el tope del rol y no resta hasta que un encargado lo aprueba |
| **Beneficio del anfitrión** | En grupos de 5 o más con reserva, el anfitrión no paga lo suyo (una vez por mesa) |
| **Sector** | Dónde se prepara un plato (cocina, parrilla, barra) o zona del salón donde está una mesa |
| **Demorado** | Ítem que superó el tiempo configurado en cocina (por defecto 20 minutos) |
| **Take away** | Pedido para retirar en el local, sin cuenta, con nombre y teléfono |
| **Vianda** | Menú del día con guarnición a elección; requiere cuenta y se retira en el bar |
| **Para revisar** | Pedido de take away que nadie retiró antes del cierre |
| **En revisión** | Pago de Mercado Pago que no coincide con lo esperado y espera que el dueño lo resuelva |
| **Webhook** | El aviso que manda Mercado Pago a la app cuando un pago cambia de estado (solo importa a quien mantiene la app) |
| **Rol / permiso** | Un rol es un conjunto de permisos; cada pantalla pide el suyo |
| **Auditoría** | El registro, que no se puede editar ni borrar, de quién hizo qué y cuándo |
