# Gateway RF 433 MHz — CautivApp

El ESP32 solo recibe el código RF y lo reenvía a Convex por HTTPS. La mesa y el motivo se resuelven en el backend, así podés cambiar la configuración desde el panel sin reflashear el ESP32.

## Hardware validado

- ESP32 DevKit 38 pines, ESP32-WROOM.
- Receptor RF WL101-341, 433 MHz, antena soldada.
- GND → GND, DATA → GPIO 27, VCC → 3V3.
- Librería Arduino **RCSwitch** de sui77.
- Señales verificadas: 24 bits, protocolo 1.

## Configuración inicial

1. En CautivApp abrí **Panel → Salón → Llamador físico**.
2. Registrá un dispositivo gateway. Copiá el secreto que aparece: se muestra una sola vez.
3. En esta carpeta copiá `config.example.h` como `config.h` y completá:
   - `WIFI_SSID` y `WIFI_PASSWORD`: red 2,4 GHz.
   - `API_URL`: por defecto apunta a staging, `https://dashing-shepherd-990.convex.site/llamador/evento`. Para otro deployment usá `https://<tu-deployment>.convex.site/llamador/evento`.
   - `DEVICE_SECRET`: el secreto del paso 2 (Panel → Salón → Llamador físico; se muestra una sola vez).

   `config.h` está ignorado por Git: no lo subas ni lo compartas. El firmware nunca imprime el secreto ni la contraseña por el monitor serie.
4. Instalá el paquete **esp32** (Arduino-ESP32 4.0.0) y la librería **RCSwitch** desde el Gestor de placas y el Gestor de bibliotecas de Arduino IDE.
5. Seleccioná **ESP32 Dev Module**, el puerto correcto y cargá `llamador-esp32.ino`.
6. Abrí el monitor serie a 115200 baudios.

La validación TLS usa el bundle de CAs incluido en el core (`useBuiltinCACertBundle()`); no hace falta cargar ningún certificado ni usar `setInsecure()`.

## Mensajes del monitor serie

- `CautivApp RF gateway listo; esperando codigos de 24 bits...`: arrancó.
- `WiFi: conectando a "<ssid>"...`: estado inicial al arrancar (nunca se imprime la contraseña).
- `WiFi conectado, IP <ip>` / `WiFi desconectado; reintentando...`: se informa una vez por cada cambio. La reconexión es automática.
- `Recibido: 3182D4 (24 bits, protocolo 1)`: llegó un código RF válido (otras señales se ignoran).
- `RF 3182D4 -> HTTP 200 (<significado>) {...}`: resultado del envío. En 2xx el significado sale del `estado` de la respuesta:
  - `creado` → `llamado registrado`
  - `duplicado` → `ya habia un llamado activo de ese motivo`
  - `repetido` → `pulsacion repetida (antirrebote)`
  - `emparejado` → `boton emparejado X` (letra del botón)
  - `emparejado_repetido` → `ya capturado en este emparejamiento`
- `RF 3182D4 descartado tras 30 s sin respuesta`: no hubo respuesta del backend en la ventana de reintento.

Latencia esperada: ~3-4 s entre apretar el botón y la respuesta, porque cada envío abre una conexión TLS nueva. No es una falla.

## Comportamiento ante fallas

- Respuesta definitiva del backend (2xx o 4xx): no se reenvía el mismo código mientras el botón siga transmitiendo (el antirrebote se renueva con cada trama recibida y se re-arma recién tras 1,5 s sin señal).
- Sin Wi-Fi, sin respuesta o error 5xx: queda **un** evento pendiente que se reintenta cada 4 s durante 30 s; pasado ese tiempo se descarta y se avisa por serie. Un botón nuevo reemplaza al pendiente.

## Problemas al cargar o arrancar el ESP32

- **`Failed to communicate with the flash chip`** al cargar, o bucle de arranque con `csum err`: en Arduino IDE (Herramientas) poné **Upload Speed 115200**, **Flash Mode DIO** y **Flash Frequency 40MHz**. Con arduino-cli: `--fqbn esp32:esp32:esp32:UploadSpeed=115200,FlashMode=dio,FlashFreq=40`. Si la carga sigue fallando, desconectá el receptor RF mientras cargás.
- **`Brownout detector was triggered`** en bucle: es un problema de alimentación. Usá un cable USB corto y de datos, directo a la PC (sin hub), o una fuente de 5 V ≥ 1 A. No desactives el detector de brownout.

## Diagnóstico por estado HTTP

| Estado | Significado | Qué revisar |
|---|---|---|
| 200 | Llamado registrado, ya activo, repetido o botón emparejado (ver el texto entre paréntesis) | Mirá Mis mesas |
| 400 | Pedido inválido | Código RF mal formado; revisá la versión del firmware |
| 401 | Gateway no autorizado | `DEVICE_SECRET` incorrecto, o dispositivo desactivado en el panel |
| 404 | Código no configurado | Cargá el código en el control correspondiente del panel |
| 409 | Mesa sin sesión abierta (o inactiva) | Abrí la mesa en CautivApp |
| 413 | Pedido demasiado grande | No debería ocurrir; revisá el firmware |
| 5xx / `<= 0` | Backend o red no disponibles | Revisá Wi-Fi y `API_URL`; se reintenta solo |

## Alta de controles

### Emparejamiento (recomendado)

Registrá el gateway una sola vez por bar (Panel → Salón → Llamador físico → Registrar gateway) y cargá su secreto en el firmware. Después no hace falta el Arduino IDE para leer códigos:

1. En **Panel → Salón → Llamador físico → Agregar control**, escribí el nombre y elegí la mesa.
2. Tocá **Emparejar**. El panel muestra "Presioná A".
3. Apretá cada botón del control, de a uno y en orden A, B, C, D. Cada código aparece en el panel apenas llega.
4. Con los cuatro capturados, ajustá la acción de cada botón (por defecto A pedir la cuenta, B quiero pedir, C necesito algo, D otro) y tocá **Guardar control**.

Reglas: dispone de 2 minutos (si se termina, **Reintentar**); sólo captura códigos que llegan desde un gateway activo; si apretás el mismo botón dos veces no ocupa dos letras; si el botón ya es de otro control el panel avisa "Ese botón ya es del control X" y el llamado de esa mesa sigue su curso normal. Para reemplazar un control perdido, **Editar → Volver a emparejar**.

### Carga manual (alternativa)

Si no podés emparejar, en el mismo lugar tocá **Cargar códigos a mano**, elegí la mesa y cargá los códigos A, B, C y D. Cada código tiene que ser hexadecimal de 6 caracteres (24 bits), que podés leer del monitor serie. Elegí el motivo de cada botón.

Los dos controles ya medidos durante el prototipo:

| Botón | Control 1 | Control 2 |
|---|---|---|
| A | `3182D4` | `E7A504` |
| B | `3182D8` | `E7A508` |
| C | `3182D1` | `E7A501` |
| D | `3182D2` | `E7A502` |

No asignes estos códigos a una mesa hasta confirmar qué control físico corresponde a esa mesa.

## Protocolo

El ESP32 hace `POST /llamador/evento` con:

- Header `Authorization: Bearer <secreto>`
- JSON `{"codigo":"3182D4"}`

El backend autentica el gateway, busca el control y el botón, encuentra la sesión abierta de la mesa y crea `waiterCalls` con `origen: "dispositivo"`. Los llamados se muestran en Mis mesas y se atienden con el mismo botón **Voy**.

El backend aplica antirrebote de 1,5 segundos y evita duplicar un motivo que ya está activo. Si la mesa no tiene una sesión abierta, no crea el llamado.

## Seguridad

- El secreto del gateway se guarda como SHA-256; el valor original no se persiste ni se vuelve a mostrar.
- HTTPS con validación de CA; el secreto viaja en el header Authorization, nunca en la URL.
- Desactivá el dispositivo desde el panel si se pierde o compromete.
- Los códigos RF no son secretos ni se usan como autenticación: el secreto del ESP32 autentica el gateway.
