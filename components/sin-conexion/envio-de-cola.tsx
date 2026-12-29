"use client";

import { useConvexAuth, useMutation } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { useEffect, useRef, useState } from "react";
import type { MensajesApi } from "@/bars";
import { useAvisoConexion } from "@/components/conexion/use-aviso-conexion";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { mensajeDeError } from "@/lib/acceso/errores";
import { cargaDelEnvio, nuevaClave } from "@/lib/comandas/comanda";
import { libresDelEnvio } from "@/lib/comandas/libre";
import { borradorDe, guardarBorrador, moverBorrador } from "@/lib/sin-conexion/borrador";
import { encolar, enviables, nuevaComanda, rechazar, sesionLocal } from "@/lib/sin-conexion/cola";
import { vaciarCola, type Puertos } from "@/lib/sin-conexion/envio";
import { actualizarCola, colaGuardada, guardarCola, useCola } from "@/lib/sin-conexion/store";

type ArgsEnviar = FunctionArgs<typeof api.comandas.enviar>;

const REINTENTO_MS = 5000;

/** One pass at a time on this page: a mutation waiting for the network keeps the turn until it is answered. */
let enCurso: Promise<unknown> | null = null;

/** modo-offline: sends what is waiting as soon as there is connection and a confirmed session. Draws nothing. */
export function EnvioDeCola({ mensajes }: { mensajes: MensajesApi }) {
  const { isAuthenticated } = useConvexAuth();
  const conectado = !useAvisoConexion();
  const abrir = useMutation(api.mesas.abrir);
  const enviar = useMutation(api.comandas.enviar);
  const hay = enviables(useCola()).length > 0;
  const [vuelta, setVuelta] = useState(0);

  const puertos = useRef<Puertos | null>(null);
  useEffect(() => {
    puertos.current = {
      leer: colaGuardada,
      guardar: guardarCola,
      abrir: (p) =>
        abrir({
          mesaId: p.mesaId as Id<"tables">,
          ...(p.comensales === null ? {} : { comensales: p.comensales }),
          clave: p.clave,
          ...(p.referencia.trim() === "" ? {} : { referencia: p.referencia.trim() }),
          ...(p.reservaId === null ? {} : { reservaId: p.reservaId as Id<"reservations"> }),
        }),
      enviar: (p) => {
        const comanda = { items: p.items, libres: p.libres, clave: p.clave };
        const libres = libresDelEnvio(comanda);
        return enviar({
          mesaId: p.mesaId as Id<"tables">,
          sessionId: p.sessionId as Id<"tableSessions">,
          clave: p.clave,
          demoraMs: Math.max(0, Date.now() - p.creadoEn),
          items: cargaDelEnvio(comanda) as ArgsEnviar["items"],
          ...(libres.length > 0 ? { libres: libres as ArgsEnviar["libres"] } : {}),
        });
      },
      mensaje: (e) => mensajeDeError(e, mensajes),
      alAbrir: (p, sessionId) => moverBorrador(sesionLocal(p.clave), sessionId),
      alRechazarApertura: (p, error) => {
        const local = sesionLocal(p.clave);
        const { items, libres = [] } = borradorDe(local);
        if (items.length === 0 && libres.length === 0) return;
        const clave = nuevaClave();
        actualizarCola((c) => rechazar(encolar(c, nuevaComanda({ clave, mesaId: p.mesaId, numero: p.numero, creadoEn: Date.now(), sessionId: local, items, libres })), clave, error));
        guardarBorrador(local, { items: [], clave: null });
      },
    };
  }, [abrir, enviar, mensajes]);

  useEffect(() => {
    if (!isAuthenticated || !conectado || !hay) return;
    let vigente = true;
    let id: number | undefined;
    enCurso ??= vaciarCola(puertos.current!).finally(() => {
      enCurso = null;
    });
    // Whatever is left (an unanswered send, or something queued just as the pass ended) gets another pass.
    void enCurso.then(() => {
      if (vigente) id = window.setTimeout(() => setVuelta((n) => n + 1), REINTENTO_MS);
    });
    return () => {
      vigente = false;
      window.clearTimeout(id);
    };
  }, [isAuthenticated, conectado, hay, vuelta]);

  return null;
}
