"use client";

import { useCallback, useState } from "react";
import type { MensajesApi } from "@/bars";
import { mensajeDeError } from "@/lib/acceso/errores";

/**
 * Corre una mutation y deja a mano el resultado: el mensaje del servidor tal
 * como vuelve (ya está en español) o el aviso de "hecho".
 */
export function useAccion(mensajes: MensajesApi) {
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const [pendiente, setPendiente] = useState(false);

  const correr = useCallback(
    async (accion: () => Promise<unknown>, mensajeHecho: string): Promise<boolean> => {
      setPendiente(true);
      setError(null);
      setHecho(null);
      try {
        await accion();
        setHecho(mensajeHecho);
        return true;
      } catch (e) {
        setError(mensajeDeError(e, mensajes));
        return false;
      } finally {
        setPendiente(false);
      }
    },
    [mensajes],
  );

  return { error, hecho, pendiente, correr };
}

export function Avisos({ error, hecho }: { error: string | null; hecho: string | null }) {
  return (
    <>
      {error && (
        <p role="alert" className="font-semibold text-danger">
          {error}
        </p>
      )}
      {hecho && (
        <p role="status" className="font-semibold text-success">
          {hecho}
        </p>
      )}
    </>
  );
}
