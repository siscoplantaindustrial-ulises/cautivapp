"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { BarCopy } from "@/bars";

/**
 * The few brand pieces client-only screens need (error boundary), handed down
 * from the server so the client bundle never ships the bar registry.
 */
export interface MarcaCliente {
  nombre: string;
  errores: BarCopy["errores"];
}

const Contexto = createContext<MarcaCliente | null>(null);

export function MarcaClienteProvider({ value, children }: { value: MarcaCliente; children: ReactNode }) {
  return <Contexto.Provider value={value}>{children}</Contexto.Provider>;
}

export function useMarcaCliente(): MarcaCliente {
  const marca = useContext(Contexto);
  if (!marca) throw new Error("useMarcaCliente fuera de MarcaClienteProvider");
  return marca;
}
