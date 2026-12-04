/*
 * CautivApp — receptor RF 433 MHz para ESP32.
 * Librerías: RCSwitch (sui77). El resto viene con el core ESP32.
 *
 * Cableado validado:
 *   Receptor GND  -> ESP32 GND
 *   Receptor DATA -> GPIO 27
 *   Receptor VCC  -> ESP32 3V3
 *
 * Configurá WiFi, URL y secreto antes de cargar. El secreto se muestra una sola vez
 * al registrar el dispositivo en Panel > Salón > Llamador físico.
 */

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <RCSwitch.h>

const char* WIFI_SSID = "TU_WIFI";
const char* WIFI_PASSWORD = "TU_PASSWORD";
const char* API_URL = "https://TU-DEPLOYMENT.convex.site/llamador/evento";
const char* DEVICE_SECRET = "PEGAR_SECRETO_DEL_PANEL";

constexpr uint8_t PIN_RF = 27;
constexpr uint8_t BITS_ESPERADOS = 24;
constexpr uint8_t PROTOCOLO_ESPERADO = 1;
constexpr unsigned long ANTIRREBOTE_MS = 1500;
constexpr unsigned long WIFI_RETRY_MS = 10000;
constexpr unsigned long HTTP_TIMEOUT_MS = 4000;

RCSwitch receptor;
WiFiClientSecure clienteSeguro;
unsigned long ultimoWifiIntento = 0;
unsigned long ultimoEnvio = 0;
unsigned long ultimoCodigo = 0;

static const char* ROOT_CA = R"PEM(
-----BEGIN CERTIFICATE-----
MIIFazCCA1OgAwIBAgISA5n...REEMPLAZAR_POR_CERTIFICADO_CA_VALIDO... 
-----END CERTIFICATE-----
)PEM";

void conectarWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  const unsigned long ahora = millis();
  if (ahora - ultimoWifiIntento < WIFI_RETRY_MS) return;
  ultimoWifiIntento = ahora;
  WiFi.disconnect();
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
}

String codigoHex(unsigned long valor) {
  char buffer[7];
  snprintf(buffer, sizeof(buffer), "%06lX", valor & 0xFFFFFFUL);
  return String(buffer);
}

bool enviarCodigo(const String& codigo) {
  if (WiFi.status() != WL_CONNECTED) return false;

  HTTPClient http;
  http.setTimeout(HTTP_TIMEOUT_MS);
  clienteSeguro.setCACert(ROOT_CA);
  if (!http.begin(clienteSeguro, API_URL)) return false;

  http.addHeader("Content-Type", "application/json");
  http.addHeader("Authorization", String("Bearer ") + DEVICE_SECRET);
  const String body = String("{\"codigo\":\"") + codigo + "\"}";
  const int status = http.POST(body);
  const String respuesta = status > 0 ? http.getString() : "";
  http.end();

  Serial.printf("RF %s -> HTTP %d %s\n", codigo.c_str(), status, respuesta.c_str());
  return status >= 200 && status < 300;
}

void setup() {
  Serial.begin(115200);
  delay(500);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  receptor.enableReceive(digitalPinToInterrupt(PIN_RF));
  Serial.println("CautivApp RF gateway listo; esperando codigos de 24 bits...");
}

void loop() {
  conectarWifi();

  if (!receptor.available()) {
    delay(5);
    return;
  }

  const unsigned long valor = receptor.getReceivedValue();
  const unsigned int bits = receptor.getReceivedBitlength();
  const unsigned int protocolo = receptor.getReceivedProtocol();
  receptor.resetAvailable();

  if (valor == 0 || bits != BITS_ESPERADOS || protocolo != PROTOCOLO_ESPERADO) return;

  const unsigned long ahora = millis();
  if (valor == ultimoCodigo && ahora - ultimoEnvio < ANTIRREBOTE_MS) return;

  const String codigo = codigoHex(valor);
  Serial.printf("Recibido: %s (%u bits, protocolo %u)\n", codigo.c_str(), bits, protocolo);

  if (enviarCodigo(codigo)) {
    ultimoCodigo = valor;
    ultimoEnvio = millis();
  }
}
