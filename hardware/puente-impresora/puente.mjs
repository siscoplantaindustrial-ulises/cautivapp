/**
 * Bridge between CautivApp and the kitchen printer. Runs on a PC of the bar, needs only Node.
 *   node puente.mjs            prints what is queued, forever
 *   node puente.mjs --prueba   prints a test ticket and exits
 */
import { readFileSync } from "node:fs";
import { imprimir, ticket } from "./escpos.mjs";
import { imprimirWindows } from "./windows.mjs";

const config = JSON.parse(readFileSync(new URL("./config.json", import.meta.url), "utf8"));
for (const clave of ["url", "secreto"]) {
  if (!config[clave]) throw new Error(`Falta "${clave}" en config.json`);
}
if (!config.ip && !config.impresora) throw new Error('Falta "ip" (impresora de red) o "impresora" (de Windows) en config.json');
const destino = config.impresora ? `Windows (${config.impresora})` : `${config.ip}:${config.puerto ?? 9100}`;
const impresora = { ip: config.ip, puerto: config.puerto ?? 9100 };
const opciones = { ancho: config.ancho, pitido: config.pitido };
const CADA_MS = 5000;
/** A printer installed in Windows ("impresora") or a network ESC/POS one ("ip"). */
const sacar = (lineas) => (config.impresora ? imprimirWindows(config.impresora, lineas) : imprimir(impresora, ticket(lineas, opciones)));

const log = (mensaje) => console.log(`${new Date().toLocaleString("es-AR")}  ${mensaje}`);

async function pedir(ruta, cuerpo) {
  const r = await fetch(new URL(ruta, config.url), {
    method: "POST",
    headers: { authorization: `Bearer ${config.secreto}`, "content-type": "application/json" },
    body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(15000),
  });
  if (r.status === 401) throw new Error("El servidor rechazó el secreto: revisá config.json o el panel");
  if (!r.ok) throw new Error(`El servidor respondió ${r.status}`);
  return r.json();
}

/** In case nobody switches it off: it closes itself at this time of the PC's clock ("" = never). */
function proximoApagado(hora = "04:00") {
  if (!hora) return Infinity;
  const [h, m] = hora.split(":").map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  if (d <= new Date()) d.setDate(d.getDate() + 1);
  return d.getTime();
}

/** Printed but not yet confirmed: if the confirmation fails, the ticket must not come out twice. */
const impresos = new Set();
let errorImpresora;
let ultimoAviso;

async function vuelta() {
  const { trabajos } = await pedir("/impresion/pendientes", errorImpresora ? { error: errorImpresora } : {});
  // With nothing queued there is no way to tell whether the printer recovered: forget the old error.
  if (trabajos.length === 0) errorImpresora = undefined;
  for (const t of trabajos) {
    if (!impresos.has(t.id)) {
      try {
        await sacar(t.lineas);
      } catch (e) {
        errorImpresora = e.message;
        throw e;
      }
      errorImpresora = undefined;
      impresos.add(t.id);
      log(`Impreso: ${t.lineas.find((l) => l.e === "titulo")?.t ?? t.id}`);
    }
    await pedir("/impresion/impreso", { id: t.id });
    impresos.delete(t.id);
  }
}

if (process.argv.includes("--prueba")) {
  await sacar([{ t: "PRUEBA", e: "titulo" }, { t: "", e: "separador" }, { t: "2 x Milanesa con puré", e: "grande" }, { t: "  * sin sal, ¿ñandú?" }]);
  log("Ticket de prueba enviado");
} else {
  log(`Puente de impresión en marcha. Impresora: ${destino}`);
  const apagado = proximoApagado(config.apagarA);
  while (Date.now() < apagado) {
    try {
      await vuelta();
      if (ultimoAviso) log("Todo en orden otra vez");
      ultimoAviso = undefined;
    } catch (e) {
      // Only changes are logged: the loop repeats every few seconds.
      if (e.message !== ultimoAviso) log(e.message);
      ultimoAviso = e.message;
    }
    await new Promise((r) => setTimeout(r, CADA_MS));
  }
  log("Apagado automático por horario de cierre");
}
