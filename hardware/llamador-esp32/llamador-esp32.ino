/*
 * CautivApp — receptor RF 433 MHz para ESP32.
 * Librerías: RCSwitch (sui77). El resto viene con el core ESP32.
 *
 * Cableado validado:
 *   Receptor GND  -> ESP32 GND
 *   Receptor DATA -> GPIO 27
 *   Receptor VCC  -> ESP32 3V3
 *
 * Configuración: copiá config.example.h como config.h y completá Wi-Fi, URL y secreto.
 * config.h está ignorado por Git. El secreto y la contraseña nunca se imprimen por Serial.
 */

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <RCSwitch.h>
#include "config.h"

constexpr uint8_t PIN_RF = 27;
constexpr uint8_t BITS_ESPERADOS = 24;
constexpr uint8_t PROTOCOLO_ESPERADO = 1;
constexpr unsigned long ANTIRREBOTE_MS = 1500;
constexpr unsigned long WIFI_RETRY_MS = 10000;
constexpr unsigned long HTTP_TIMEOUT_MS = 4000;
constexpr unsigned long REINTENTO_MS = 4000;
constexpr unsigned long VENTANA_REINTENTO_MS = 30000;

RCSwitch receptor;
WiFiClientSecure clienteSeguro;
unsigned long ultimoWifiIntento = 0;
bool wifiConectado = false;

// Ultimo codigo con respuesta definitiva del backend (para no reenviar mientras el boton sigue transmitiendo).
unsigned long ultimoEnvio = 0;
unsigned long ultimoCodigo = 0;

// Un unico evento pendiente por falla de red o 5xx.
bool hayPendiente = false;
unsigned long pendienteValor = 0;
unsigned long pendienteDesde = 0;
unsigned long pendienteUltimoIntento = 0;

void informarWifi() {
  const bool conectado = WiFi.status() == WL_CONNECTED;
  if (conectado == wifiConectado) return;
  wifiConectado = conectado;
  if (conectado) {
    Serial.printf("WiFi conectado, IP %s\n", WiFi.localIP().toString().c_str());
  } else {
    Serial.println("WiFi desconectado; reintentando...");
  }
}

// Significado de un 2xx segun el "estado" del cuerpo JSON ({"ok":true,"estado":"..."}).
String significado2xx(const String& respuesta) {
  if (respuesta.indexOf("\"estado\":\"creado\"") >= 0) return "llamado registrado";
  if (respuesta.indexOf("\"estado\":\"duplicado\"") >= 0) return "ya habia un llamado activo de ese motivo";
  if (respuesta.indexOf("\"estado\":\"repetido\"") >= 0) return "pulsacion repetida (antirrebote)";
  if (respuesta.indexOf("\"estado\":\"emparejado_repetido\"") >= 0) return "ya capturado en este emparejamiento";
  if (respuesta.indexOf("\"estado\":\"emparejado\"") >= 0) {
    const int i = respuesta.indexOf("\"boton\":\"");
    if (i >= 0 && i + 9 < (int)respuesta.length()) return String("boton emparejado ") + respuesta.charAt(i + 9);
    return "boton emparejado";
  }
  return "respuesta 2xx";
}

String significado(int status, const String& respuesta) {
  if (status <= 0) return "sin conexion con el backend";
  if (status >= 200 && status < 300) return significado2xx(respuesta);
  switch (status) {
    case 400: return "pedido invalido";
    case 401: return "gateway no autorizado (revisar DEVICE_SECRET)";
    case 404: return "codigo no configurado";
    case 409: return "mesa sin sesion abierta";
    case 413: return "pedido demasiado grande";
  }
  if (status >= 500) return "error del backend";
  return "respuesta inesperada";
}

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

// Devuelve el status HTTP, o 0 si no hubo respuesta.
int enviarCodigo(const String& codigo) {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.printf("RF %s -> sin WiFi\n", codigo.c_str());
    return 0;
  }

  HTTPClient http;
  http.setTimeout(HTTP_TIMEOUT_MS);
  if (!http.begin(clienteSeguro, API_URL)) return 0;

  http.addHeader("Content-Type", "application/json");
  http.addHeader("Authorization", String("Bearer ") + DEVICE_SECRET);
  const String body = String("{\"codigo\":\"") + codigo + "\"}";
  const int status = http.POST(body);
  const String respuesta = status > 0 ? http.getString() : "";
  http.end();

  Serial.printf("RF %s -> HTTP %d (%s) %s\n", codigo.c_str(), status, significado(status, respuesta).c_str(), respuesta.c_str());
  return status;
}

void setup() {
  Serial.begin(115200);
  delay(500);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.printf("WiFi: conectando a \"%s\"...\n", WIFI_SSID);
  clienteSeguro.useBuiltinCACertBundle();

  receptor.enableReceive(digitalPinToInterrupt(PIN_RF));
  Serial.println("CautivApp RF gateway listo; esperando codigos de 24 bits...");
}

// Intenta enviar un codigo. Respuesta definitiva (2xx/4xx): se da por atendido.
// Red caida o 5xx: queda pendiente para reintentar.
void intentarEnvio(unsigned long valor) {
  const int status = enviarCodigo(codigoHex(valor));
  if (status >= 200 && status < 500) {
    ultimoCodigo = valor;
    ultimoEnvio = millis();
    hayPendiente = false;
    return;
  }
  if (!hayPendiente) {
    hayPendiente = true;
    pendienteValor = valor;
    pendienteDesde = millis();
  }
  pendienteUltimoIntento = millis();
}

void reintentarPendiente() {
  if (!hayPendiente) return;
  const unsigned long ahora = millis();
  if (ahora - pendienteDesde > VENTANA_REINTENTO_MS) {
    Serial.printf("RF %s descartado tras %lu s sin respuesta\n", codigoHex(pendienteValor).c_str(), VENTANA_REINTENTO_MS / 1000);
    hayPendiente = false;
    return;
  }
  if (ahora - pendienteUltimoIntento < REINTENTO_MS) return;
  intentarEnvio(pendienteValor);
}

void loop() {
  conectarWifi();
  informarWifi();
  reintentarPendiente();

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
  if (valor == ultimoCodigo && ahora - ultimoEnvio < ANTIRREBOTE_MS) {
    ultimoEnvio = ahora;  // boton sostenido: se re-arma solo tras 1,5 s sin tramas
    return;
  }
  if (hayPendiente && valor == pendienteValor) return;

  Serial.printf("Recibido: %s (%u bits, protocolo %u)\n", codigoHex(valor).c_str(), bits, protocolo);
  hayPendiente = false;  // un codigo nuevo reemplaza al pendiente
  intentarEnvio(valor);
}
