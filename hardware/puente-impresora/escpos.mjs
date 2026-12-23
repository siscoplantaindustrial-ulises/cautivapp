/** Turns the lines the server sends into ESC/POS bytes and talks to the printer over TCP (port 9100). */
import net from "node:net";

const ESC = 0x1b;
const GS = 0x1d;
/** 80 mm paper in the normal font; 58 mm printers fit 32. */
export const ANCHO = 48;

/** PC850, the code page with Spanish letters that practically every ESC/POS printer has. */
const PC850 = { á: 0xa0, é: 0x82, í: 0xa1, ó: 0xa2, ú: 0xa3, ñ: 0xa4, Ñ: 0xa5, ü: 0x81, Ü: 0x9a, "¿": 0xa8, "¡": 0xad, "°": 0xf8, Á: 0xb5, É: 0x90, Í: 0xd6, Ó: 0xe0, Ú: 0xe9 };

/** Only printable characters reach the printer: a note cannot smuggle printer commands. */
export function texto(t) {
  const bytes = [];
  for (const c of String(t).normalize("NFC")) {
    const code = c.codePointAt(0);
    if (code >= 0x20 && code < 0x7f) bytes.push(code);
    else if (PC850[c] !== undefined) bytes.push(PC850[c]);
    else if (code > 0x7f) {
      const base = c.normalize("NFD").codePointAt(0);
      bytes.push(base >= 0x20 && base < 0x7f ? base : 0x3f);
    } else bytes.push(0x20);
  }
  return Buffer.from(bytes);
}

const ESTILOS = {
  titulo: { centrado: true, negrita: true, tamano: 0x11 },
  grande: { centrado: false, negrita: true, tamano: 0x01 },
  normal: { centrado: false, negrita: false, tamano: 0x00 },
};

export function ticket(lineas, { ancho = ANCHO, pitido = true } = {}) {
  const partes = [Buffer.from([ESC, 0x40, ESC, 0x74, 2])];
  for (const linea of lineas) {
    if (linea.e === "separador") {
      partes.push(Buffer.from([ESC, 0x61, 0, ESC, 0x45, 0, GS, 0x21, 0]), texto("-".repeat(ancho)), Buffer.from("\n"));
      continue;
    }
    const s = ESTILOS[linea.e] ?? ESTILOS.normal;
    partes.push(Buffer.from([ESC, 0x61, s.centrado ? 1 : 0, ESC, 0x45, s.negrita ? 1 : 0, GS, 0x21, s.tamano]), texto(linea.t), Buffer.from("\n"));
  }
  // Buzzer (ignored by printers without one), feed past the cutter and cut.
  if (pitido) partes.push(Buffer.from([ESC, 0x42, 3, 2]));
  partes.push(Buffer.from([GS, 0x21, 0, ESC, 0x64, 4, GS, 0x56, 1]));
  return Buffer.concat(partes);
}

/** Real-time status (DLE EOT n). `null` when the printer does not answer it. */
function consultar(socket, n, espera) {
  return new Promise((resolve) => {
    const listo = (valor) => {
      clearTimeout(reloj);
      socket.off("data", alLlegar);
      resolve(valor);
    };
    const alLlegar = (d) => listo(d[0]);
    const reloj = setTimeout(() => listo(null), espera);
    socket.on("data", alLlegar);
    socket.write(Buffer.from([0x10, 0x04, n]));
  });
}

/** Sends one ticket. Rejects when the printer is unreachable, open or out of paper. */
export function imprimir({ ip, puerto = 9100 }, datos, { espera = 800, limite = 8000 } = {}) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: ip, port: puerto });
    const fallar = (mensaje) => {
      socket.destroy();
      reject(new Error(mensaje));
    };
    socket.setTimeout(limite, () => fallar("La impresora no responde"));
    socket.on("error", (e) => fallar(`No se pudo conectar con la impresora (${e.code ?? e.message})`));
    socket.once("connect", async () => {
      const papel = await consultar(socket, 4, espera);
      if (papel !== null && (papel & 0x60) !== 0) return fallar("La impresora no tiene papel");
      const causa = papel === null ? null : await consultar(socket, 2, espera);
      if (causa !== null && (causa & 0x04) !== 0) return fallar("La impresora tiene la tapa abierta");
      if (causa !== null && (causa & 0x40) !== 0) return fallar("La impresora informa un error");
      socket.end(datos, () => resolve());
    });
  });
}
