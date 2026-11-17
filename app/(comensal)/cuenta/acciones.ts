"use server";

import { auth, clerkClient } from "@clerk/nextjs/server";
import { isClerkAPIResponseError } from "@clerk/nextjs/errors";
import { fetchMutation } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { decidirBaja, type ResultadoBaja } from "@/lib/acceso/baja";

export type RespuestaBaja = { ok: true; cuentaBorrada: boolean } | { ok: false };

/**
 * Baja completa del cliente (S7, L6). No recibe nada del navegador: la persona sale de
 * la sesión de Clerk verificada acá, y Convex la resuelve de nuevo desde el token.
 * 1) Convex anonimiza el perfil y, si no es personal, borra la fila de `users`.
 * 2) Solo si no es personal, se borra la cuenta de Clerk.
 * Se puede reintentar: si Convex ya terminó, el reintento da NOT_FOUND y se sigue con Clerk.
 */
export async function pedirBaja(): Promise<RespuestaBaja> {
  const sesion = await auth();
  if (!sesion.userId) return { ok: false };
  const token = await sesion.getToken({ template: "convex" });
  if (!token) return { ok: false };

  let resultado: ResultadoBaja;
  try {
    const { esPersonal } = await fetchMutation(api.customers.requestDeletion, {}, { token });
    resultado = { ok: true, esPersonal };
  } catch (error) {
    resultado = { ok: false, error };
  }

  const decision = decidirBaja(resultado);
  if (decision === "fallar") return { ok: false };
  if (decision === "conservar") return { ok: true, cuentaBorrada: false };

  try {
    await (await clerkClient()).users.deleteUser(sesion.userId);
  } catch (error) {
    // 404: la cuenta ya no existe (un reintento); no hay nada más que borrar.
    if (!(isClerkAPIResponseError(error) && error.status === 404)) return { ok: false };
  }
  return { ok: true, cuentaBorrada: true };
}
