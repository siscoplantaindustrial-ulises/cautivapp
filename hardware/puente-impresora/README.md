# Puente de impresión de cocina

La app no le habla a la impresora: deja las comandas en una cola de Convex y este programa, en una PC del local, las imprime por red (ESC/POS, puerto 9100).

## Qué hace falta

- Impresora térmica de 80 mm con **Ethernet o Wi-Fi** y **ESC/POS**, en la misma red que la PC.
- Una PC con [Node.js](https://nodejs.org) 18 o más, prendida durante el servicio. No hay que instalar paquetes.

## Puesta en marcha

1. En el router, reservale una IP fija a la impresora.
2. En CautivApp: **Panel → Salón → Impresora de cocina**, registrala y copiá el secreto (se muestra una sola vez).
3. Copiá esta carpeta a la PC, copiá `config.example.json` como `config.json` y completá:
   - `url`: la dirección `.convex.site` del deployment (staging: `https://dashing-shepherd-990.convex.site`).
   - `secreto`: el del paso 2.
   - `ip`: la de la impresora. Con papel de 58 mm, `ancho`: 32.
4. Probá: `node puente.mjs --prueba`. Tiene que salir un ticket.
5. Creá los accesos directos del escritorio: `powershell -ExecutionPolicy Bypass -File .\instalar-windows.ps1`
6. Desactivá la suspensión automática de la PC.

`config.json` tiene el secreto: no lo subas ni lo compartas.

## Impresora instalada en Windows

En lugar de `ip`, poné `"impresora": "predeterminada"` (o su nombre exacto en Windows). Sirve para una térmica USB o para probar con una común, que gasta una hoja por comanda. En este modo no se avisa si falta papel.

## Probar sin impresora

En una terminal `node simulador.mjs`; en `config.json` poné `"ip": "127.0.0.1"` y corré `node puente.mjs` en otra.

## Cómo se comporta

- Imprime solo mientras está encendida: **Encender impresora** al abrir y **Apagar impresora** al cerrar, desde el escritorio. Apagada no consulta al servidor.
- Si nadie la apaga, se cierra sola a las 04:00 (`apagarA` en `config.json`).
- Lo enviado con la impresora apagada sale al encenderla (hasta 6 horas y con la mesa abierta).
- Sale un ticket por cada comanda enviada (y por ítems agregados), solo con los ítems de los sectores elegidos en el panel.
- Anular un ítem que ya salió (y no se entregó) imprime un ticket `ANULADO`.
- Sin papel, con la tapa abierta o sin red, reintenta cada 5 segundos y la pantalla de cocina lo avisa.
- Take away y viandas no se imprimen.
