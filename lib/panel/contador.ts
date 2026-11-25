import { rellenar } from "@/lib/acceso/personal";

/** Cantidad que se dibuja en el círculo de una pestaña: nada para 0 (o sin dato), "9+" desde 10. */
export function textoContador(cantidad: number | undefined): string | null {
  if (cantidad === undefined || !Number.isFinite(cantidad) || cantidad < 1) return null;
  const n = Math.floor(cantidad);
  return n > 9 ? "9+" : String(n);
}

/** Etiqueta accesible con la cantidad real (no la recortada): "12 para revisar". */
export function etiquetaContador(cantidad: number, plantilla: string): string {
  return rellenar(plantilla, { n: Math.floor(cantidad) });
}
