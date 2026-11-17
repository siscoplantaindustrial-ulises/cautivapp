"use client";

import { createContext, useContext, type ReactNode } from "react";

/** Lo que las pantallas de personal saben del usuario: viene de `users:me`. */
export interface Acceso {
  nombre: string;
  email: string;
  rolNombre: string | null;
  permisos: readonly string[];
}

const Contexto = createContext<Acceso | null>(null);

export function AccesoProvider({ valor, children }: { valor: Acceso; children: ReactNode }) {
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

/** `null` cuando no hay sesión (Clerk apagado, build de CI). */
export function useAcceso(): Acceso | null {
  return useContext(Contexto);
}
