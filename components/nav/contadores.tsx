"use client";

import { useQuery } from "convex/react";
import { createContext, useContext, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";

interface Valor {
  /** Cantidad por href de pestaña; una pestaña sin clave no tiene contador. */
  cantidades: Readonly<Record<string, number>>;
  /** Etiqueta accesible, con `{n}`: "{n} para revisar". */
  plantilla: string;
}

const Contexto = createContext<Valor | null>(null);

/**
 * Contadores en vivo de las pestañas del panel (panel-contadores S3 S4). Solo el panel lo monta:
 * /mozo y /cocina no lo tienen y su navegación no cambia. El servidor ya filtra por permiso.
 */
export function ContadoresDelPanel({ plantilla, children }: { plantilla: string; children: ReactNode }) {
  const cantidades = useQuery(api.panel.contadores);
  return <Contexto.Provider value={{ cantidades: cantidades ?? {}, plantilla }}>{children}</Contexto.Provider>;
}

export function useContadores(): Valor | null {
  return useContext(Contexto);
}
