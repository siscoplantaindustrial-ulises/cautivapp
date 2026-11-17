import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";

export type DatosPropios = FunctionReturnType<typeof api.users.ensureUser>;

const porUsuario = new Map<string, Promise<DatosPropios>>();

/** `ensureUser` una sola vez por sesión del navegador y usuario; si falla, se puede reintentar. */
export function asegurarUsuario(userId: string, ensure: () => Promise<DatosPropios>): Promise<DatosPropios> {
  let promesa = porUsuario.get(userId);
  if (!promesa) {
    promesa = ensure().catch((error: unknown) => {
      porUsuario.delete(userId);
      throw error;
    });
    porUsuario.set(userId, promesa);
  }
  return promesa;
}

export function olvidarSesiones() {
  porUsuario.clear();
}
