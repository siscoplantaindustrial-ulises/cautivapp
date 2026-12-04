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
3. Editá `llamador-esp32.ino` y completá:
   - `WIFI_SSID`
   - `WIFI_PASSWORD`
   - `API_URL`: `https://<tu-deployment>.convex.site/llamador/evento`
   - `DEVICE_SECRET`: secreto del paso 2.
4. Configurá un certificado raíz CA válido en `ROOT_CA` para validar TLS. No uses `setInsecure()` en producción.
5. Instalá RCSwitch desde el Library Manager de Arduino IDE.
6. Seleccioná **ESP32 Dev Module**, el puerto correcto y cargá el firmware.
7. Abrí el monitor serie a 115200 baudios.

## Alta de controles

En **Panel → Salón → Llamador físico**, agregá un control remoto, elegí su mesa y cargá los códigos A, B, C y D. Cada código tiene que ser hexadecimal de 6 caracteres (24 bits). Elegí el motivo de cada botón.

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
