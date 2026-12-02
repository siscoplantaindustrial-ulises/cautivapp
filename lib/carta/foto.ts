export const TIPOS_FOTO = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_BYTES_FOTO = 5 * 1024 * 1024;

export type ErrorFoto = "tipo" | "tamano";

/** S7: control previo en el navegador (el servidor valida de nuevo). `null` = se puede subir. */
export function validarFoto(archivo: { type: string; size: number }): ErrorFoto | null {
  if (!(TIPOS_FOTO as readonly string[]).includes(archivo.type)) return "tipo";
  if (archivo.size > MAX_BYTES_FOTO) return "tamano";
  return null;
}
