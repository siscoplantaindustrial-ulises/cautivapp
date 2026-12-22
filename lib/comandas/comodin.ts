import { parsearPesos } from "@/lib/carta/dinero";
import { COMODIN_DESCRIPCION_MAX } from "@/convex/_lib/pedidos";

/** Ítem comodín: what the waiter typed, checked before sending. The server stays the authority. */
export function validarComodin(f: { descripcion: string; monto: string }):
  | { ok: true; descripcion: string; monto: number }
  | { ok: false; errores: { descripcion?: true; monto?: true } } {
  const descripcion = f.descripcion.trim().replace(/\s+/g, " ");
  const monto = parsearPesos(f.monto);
  const errores: { descripcion?: true; monto?: true } = {};
  if (descripcion === "" || [...descripcion].length > COMODIN_DESCRIPCION_MAX) errores.descripcion = true;
  if (monto === null || monto <= 0) errores.monto = true;
  return monto === null || Object.keys(errores).length > 0 ? { ok: false, errores } : { ok: true, descripcion, monto };
}
