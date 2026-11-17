"use client";

import { useCallback, useState } from "react";
import type { MensajesApi } from "@/bars";
import { mensajeDeError } from "@/lib/acceso/errores";
import { codigoDeError } from "@/lib/carta/errores";

export type Resultado<T> = { ok: true; valor: T } | { ok: false; codigo: string | null };

/** Botón cuadrado de 48 px para subir/bajar. */
export const botonIcono =
  "inline-flex min-h-12 min-w-12 items-center justify-center rounded-md border border-rule bg-surface text-xl font-bold disabled:opacity-50";

/**
 * Como `useAccion` del acceso, pero devuelve el resultado, deja elegir el mensaje de
 * un CONFLICT (que cambia de sentido según la acción) y detecta el aviso S14:
 * una edición con `sobrescribio: true` ganó sobre el cambio de otra persona.
 */
export function useAccionCarta(mensajes: MensajesApi, avisoSobrescribio: string) {
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [pendiente, setPendiente] = useState(false);

  const correr = useCallback(
    async <T,>(
      accion: () => Promise<T>,
      mensajeHecho: string,
      alConflicto?: string,
    ): Promise<Resultado<T>> => {
      setPendiente(true);
      setError(null);
      setHecho(null);
      setAviso(null);
      try {
        const valor = await accion();
        setHecho(mensajeHecho);
        if (typeof valor === "object" && valor !== null && (valor as { sobrescribio?: unknown }).sobrescribio === true) {
          setAviso(avisoSobrescribio);
        }
        return { ok: true, valor };
      } catch (e) {
        const codigo = codigoDeError(e);
        setError(codigo === "CONFLICT" && alConflicto !== undefined ? alConflicto : mensajeDeError(e, mensajes));
        return { ok: false, codigo };
      } finally {
        setPendiente(false);
      }
    },
    [mensajes, avisoSobrescribio],
  );

  const fallar = useCallback((mensaje: string) => {
    setHecho(null);
    setAviso(null);
    setError(mensaje);
  }, []);

  return { error, hecho, aviso, pendiente, correr, fallar };
}

export function AvisosCarta({ error, hecho, aviso }: { error: string | null; hecho: string | null; aviso: string | null }) {
  return (
    <>
      {error && (
        <p role="alert" className="font-semibold text-danger">
          {error}
        </p>
      )}
      {aviso && (
        <p role="status" className="rounded-md border border-info px-3 py-2 font-semibold text-info">
          {aviso}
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
