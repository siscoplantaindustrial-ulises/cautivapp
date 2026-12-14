import { parsearPesos } from "@/lib/carta/dinero";
import { PRECIO_MAX } from "@/convex/_lib/carta";

/** Mismo tope de nombre que el servidor (`validNombre`). */
const NOMBRE_MAX = 100;

export type LecturaAtajo = { ok: true; nombre: string; precio: number } | { ok: false; campo: "nombre" | "precio" };

/** S12: lo que escribe el formulario de atajos → nombre recortado y precio en centavos; si algo no sirve, el campo con error. */
export function leerAtajo(nombreTexto: string, precioTexto: string): LecturaAtajo {
  const nombre = nombreTexto.trim();
  if (nombre === "" || nombre.length > NOMBRE_MAX) return { ok: false, campo: "nombre" };
  const precio = parsearPesos(precioTexto);
  if (precio === null || precio <= 0 || precio > PRECIO_MAX) return { ok: false, campo: "precio" };
  return { ok: true, nombre, precio };
}
