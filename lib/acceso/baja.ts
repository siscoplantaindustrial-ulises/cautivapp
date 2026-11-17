export type ResultadoBaja = { ok: true; esPersonal: boolean } | { ok: false; error: unknown };

/**
 * Qué hacer con la cuenta de Clerk tras pedir la baja en Convex (L6).
 * La cuenta se borra SOLO si Convex respondió explícitamente `esPersonal === false`.
 * - `esPersonal === true`: se conserva (el personal sigue ingresando).
 * - Cualquier error (incluido NOT_FOUND) o respuesta que no sea un booleano: no se
 *   toca Clerk y se falla para reintentar. Borrar ante la duda podría eliminar la
 *   cuenta de alguien del personal.
 */
export function decidirBaja(resultado: ResultadoBaja): "borrar-clerk" | "conservar" | "fallar" {
  if (!resultado.ok) return "fallar";
  if (resultado.esPersonal === false) return "borrar-clerk";
  if (resultado.esPersonal === true) return "conservar";
  return "fallar";
}
