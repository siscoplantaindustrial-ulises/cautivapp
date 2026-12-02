export const TIPOS_FOTO = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_BYTES_FOTO = 5 * 1024 * 1024;

export type ErrorFoto = "tipo" | "tamano";

/** S7: control previo en el navegador (el servidor valida de nuevo). `null` = se puede subir. */
export function validarFoto(archivo: { type: string; size: number }): ErrorFoto | null {
  if (!(TIPOS_FOTO as readonly string[]).includes(archivo.type)) return "tipo";
  if (archivo.size > MAX_BYTES_FOTO) return "tamano";
  return null;
}

/** Lado más largo permitido para lo que se sube (nunca se agranda). */
export const LADO_MAX_FOTO = 1280;
/** Tope de lo guardado en el servidor (`convex/fotos.ts`); lo que se sube tiene que entrar. */
export const MAX_BYTES_SUBIDA = 1024 * 1024;
export const CALIDAD_FOTO = 0.8;

/** Medidas de salida: el lado largo a lo sumo `LADO_MAX_FOTO`, proporción intacta, sin agrandar. */
export function dimensionesObjetivo(ancho: number, alto: number): { ancho: number; alto: number; cambia: boolean } {
  const largo = Math.max(ancho, alto);
  if (largo <= LADO_MAX_FOTO) return { ancho, alto, cambia: false };
  const escala = LADO_MAX_FOTO / largo;
  return { ancho: Math.max(1, Math.round(ancho * escala)), alto: Math.max(1, Math.round(alto * escala)), cambia: true };
}

/** `canvas.toBlob` devuelve otro tipo si no sabe codificar WebP: en ese caso se reintenta en JPEG. */
export function elegirFormato(tipoObtenido: string): "ok" | "reintentar-jpeg" {
  return tipoObtenido === "image/webp" ? "ok" : "reintentar-jpeg";
}

/** JPEG no tiene transparencia: ahí el fondo va blanco (si no, lo transparente queda negro). WebP conserva el alfa. */
export function fondoParaFormato(tipo: "image/webp" | "image/jpeg"): string | null {
  return tipo === "image/jpeg" ? "white" : null;
}

/** Se sube el original solo si ya entra en medidas y peso y re-codificar no lo achica. */
export function decidirSalida(p: { cambiaDimensiones: boolean; tamanoOriginal: number; tamanoNuevo: number }): "original" | "nuevo" {
  if (p.cambiaDimensiones || p.tamanoOriginal > MAX_BYTES_SUBIDA) return "nuevo";
  return p.tamanoNuevo < p.tamanoOriginal ? "nuevo" : "original";
}
