/** Prints through a printer installed in Windows (any driver: laser, inkjet or a USB thermal one). */
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./imprimir-windows.ps1", import.meta.url));

/** `nombre` is the printer's name in Windows, or "predeterminada". The ticket travels in a file, never in the command. */
export async function imprimirWindows(nombre, lineas) {
  const carpeta = await mkdtemp(join(tmpdir(), "comanda-"));
  const archivo = join(carpeta, "ticket.json");
  try {
    await writeFile(archivo, JSON.stringify(lineas), "utf8");
    const args = ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", SCRIPT, "-Archivo", archivo];
    if (nombre !== "predeterminada") args.push("-Impresora", nombre);
    await new Promise((resolve, reject) => {
      execFile("powershell.exe", args, { timeout: 30000, windowsHide: true }, (error) =>
        error ? reject(new Error("Windows no pudo imprimir: revisá la impresora")) : resolve(),
      );
    });
  } finally {
    await rm(carpeta, { recursive: true, force: true });
  }
}
