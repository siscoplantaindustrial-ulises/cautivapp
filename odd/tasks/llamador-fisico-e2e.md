# Llamador físico — cierre del circuito de punta a punta

Continuación de PR #10 (ya en `staging` y `main`). Objetivo: dejar el firmware compilable y seguro, cubrir con tests los caminos del endpoint y guiar la prueba física hasta ver el llamado en Mis mesas.
Rama: `feature/llamador-fisico-e2e` (desde `staging`). Nada se despliega a producción desde esta rama.

## Specs

- S1. Firmware compila con el entorno validado (Arduino IDE 2.x, paquete ESP32 4.0.0, placa ESP32 Dev Module, RCSwitch). Evidencia de partida: `arduino-cli compile --fqbn esp32:esp32:esp32` falla con `error: 'x509_crt_bundle' was not declared in this scope` (línea 60). "El ESP32 debe poder recibir códigos RF, identificar el código configurado y enviar el evento correspondiente al backend." TLS se valida contra CA (sin `setInsecure()`).
- S2. "El secreto debe tratarse como una credencial sensible. No incluirlo en Git, documentación pública, commits ni logs." / "No colocar credenciales en el repositorio." Las credenciales del firmware (Wi-Fi, URL, secreto) viven en un archivo local ignorado por Git; el repo sólo tiene una plantilla con placeholders. El monitor serie nunca imprime el secreto ni la contraseña.
- S3. Resiliencia del firmware: "Pulsaciones repetidas.", "Wi-Fi desconectado.", "Reconexión automática.", "Backend temporalmente inaccesible." Una respuesta definitiva del backend (2xx o 4xx) no se reenvía mientras el botón sigue transmitiendo; un fallo de red o 5xx deja el evento pendiente y se reintenta por un tiempo acotado. El monitor serie informa conexión/desconexión de Wi-Fi.
- S4. Tests (Vitest + convex-test) del endpoint `POST /llamador/evento` y de `registrarEvento`: "Código desconocido.", "Gateway inválido o revocado.", "Mesa sin sesión abierta.", "Pulsaciones repetidas.", duplicado de motivo activo, payload inválido/grande, y que el llamado creado "aparece en Mis mesas" y que "Pulsar «Voy»" lo deja "atendido". Cada test verifica status HTTP, cuerpo y que no se crean llamados cuando se rechaza.
- S5. "Documentá cualquier configuración manual necesaria." README de hardware coherente con el firmware real (sin referencias a `ROOT_CA` inexistente), con la URL de staging y la secuencia de prueba.

## Tasks

- T1 — S1, S2, S3, S5 — writer: `hardware/llamador-esp32/**`, `.gitignore` — commit: pendiente
- T2 — S4 — writer: `convex/llamadores*.test.ts` — commit: pendiente
- T3 — prueba física de punta a punta (humano + coordinador) — pendiente

## Log

- L1. Pedido original del usuario (CATCH-UP — Integración del llamador físico RF 433 MHz en CautivApp), objetivo final: "apretar un botón físico en una mesa y que el llamado aparezca automáticamente en Mis mesas de CautivApp. No damos el proyecto por terminado hasta comprobar ese flujo de punta a punta."
- L2. Estado verificado por el coordinador: PR #10 mergeado (904fb98) en `staging` y luego en `main` vía PR #11/#15; CI verde en el merge y en `staging` HEAD 2581a59; deploys de GitHub `staging` (2581a59) y `production` (86c36b0). Convex staging = `dashing-shepherd-990` (leído del bundle público de `https://staging--cautivapp.netlify.app`). `POST https://dashing-shepherd-990.convex.site/llamador/evento` sin auth → 401 `unauthorized`; bearer falso → 401; cuerpo no JSON → 400 `invalid_json`. El backend no requiere variables de entorno nuevas.
- L3. Auditoría: Mis mesas (`resumenLlamados`/`voyMesa`) no filtra por `origen` ni `accesoId`, así que los llamados de dispositivo se muestran y se atienden. `llamadores.test.ts` sólo tiene 4 tests (feliz, secreto erróneo, código desconocido, repetido).
