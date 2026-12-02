import { CALIDAD_FOTO, MAX_BYTES_SUBIDA, decidirSalida, dimensionesObjetivo, elegirFormato, fondoParaFormato } from "./foto";

function aBlob(canvas: HTMLCanvasElement, tipo: string, calidad: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, tipo, calidad));
}

/**
 * Achica la foto en el navegador antes de subirla (lado largo ≤ 1280 px, WebP o JPEG si no hay WebP).
 * Devuelve el archivo a subir (puede ser el original) o lanza si no se pudo procesar.
 */
export async function reducirFoto(archivo: File): Promise<Blob> {
  const bitmap = await createImageBitmap(archivo, { imageOrientation: "from-image" });
  try {
    const meta = dimensionesObjetivo(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = meta.ancho;
    canvas.height = meta.alto;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    const dibujar = (tipo: "image/webp" | "image/jpeg") => {
      ctx.clearRect(0, 0, meta.ancho, meta.alto);
      const fondo = fondoParaFormato(tipo);
      if (fondo) {
        ctx.fillStyle = fondo;
        ctx.fillRect(0, 0, meta.ancho, meta.alto);
      }
      ctx.drawImage(bitmap, 0, 0, meta.ancho, meta.alto);
    };

    let nuevo: Blob | null = null;
    let sinWebp = false;
    for (const calidad of [CALIDAD_FOTO, 0.6, 0.4]) {
      let blob: Blob | null = null;
      if (!sinWebp) {
        dibujar("image/webp");
        blob = await aBlob(canvas, "image/webp", calidad);
        if (!blob || elegirFormato(blob.type) === "reintentar-jpeg") sinWebp = true;
      }
      if (sinWebp) {
        dibujar("image/jpeg");
        blob = await aBlob(canvas, "image/jpeg", calidad);
      }
      if (!blob) throw new Error("codificar");
      nuevo = blob;
      if (blob.size <= MAX_BYTES_SUBIDA) break;
    }
    if (!nuevo) throw new Error("codificar");
    const salida = decidirSalida({ cambiaDimensiones: meta.cambia, tamanoOriginal: archivo.size, tamanoNuevo: nuevo.size });
    if (salida === "original") return archivo;
    if (nuevo.size > MAX_BYTES_SUBIDA) throw new Error("muy-pesada");
    return nuevo;
  } finally {
    bitmap.close();
  }
}
