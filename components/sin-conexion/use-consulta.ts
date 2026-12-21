"use client";

import { useConvexAuth, useQuery } from "convex/react";
import { getFunctionName, type FunctionArgs, type FunctionReference, type FunctionReturnType } from "convex/server";
import { useCallback, useEffect } from "react";
import { guardarClave, leerClave, PREFIJO_DATOS, useClaveLeida } from "@/lib/sin-conexion/almacen";

type Consulta = FunctionReference<"query">;

/**
 * modo-offline: a live query that only runs once the session is confirmed. The waiter's screens can be drawn before
 * that (opened without connection), and a staff query without identity throws. Until then it reads as loading.
 */
export function useConsultaViva<Q extends Consulta>(consulta: Q, args: FunctionArgs<Q> | "skip"): FunctionReturnType<Q> | undefined {
  const { isAuthenticated } = useConvexAuth();
  return useQuery(consulta as Consulta, args === "skip" || !isAuthenticated ? "skip" : args) as FunctionReturnType<Q> | undefined;
}

const claveDe = (consulta: Consulta, args: unknown) => `${PREFIJO_DATOS}${getFunctionName(consulta)}:${JSON.stringify(args)}`;

/** The same, keeping the last answer on the device: it is what the waiter sees while there is no other. */
export function useConsulta<Q extends Consulta>(consulta: Q, args: FunctionArgs<Q> | "skip"): FunctionReturnType<Q> | undefined {
  const viva = useConsultaViva(consulta, args);
  const clave = args === "skip" ? null : claveDe(consulta, args);

  useEffect(() => {
    if (viva === undefined || clave === null) return;
    const crudo = JSON.stringify(viva);
    if (leerClave(clave) !== crudo) guardarClave(clave, crudo);
  }, [viva, clave]);

  const leer = useCallback((crudo: string | null): FunctionReturnType<Q> | undefined => {
    if (crudo === null) return undefined;
    try {
      return JSON.parse(crudo) as FunctionReturnType<Q>;
    } catch {
      return undefined;
    }
  }, []);
  const guardada = useClaveLeida(viva === undefined ? clave : null, leer);
  return viva !== undefined ? viva : guardada;
}
