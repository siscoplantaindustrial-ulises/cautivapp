"use client";

import { useAcceso } from "@/components/acceso/contexto";
import { useAvisoConexion } from "@/components/conexion/use-aviso-conexion";
import { api } from "@/convex/_generated/api";
import { useEffect } from "react";
import { clerkCdn } from "@/lib/sin-conexion/sw";
import { useConsulta } from "./use-consulta";

const CADA_MS = 5 * 60_000;

/**
 * modo-offline: while there is connection, keeps on the device what the waiter needs to work without it: the carta
 * with its variants, every table with its items, and the app itself (service worker). Draws nothing.
 */
export function PrecargaMozo() {
  const puedeCargar = (useAcceso()?.permisos ?? []).includes("orders.create");
  const conectado = !useAvisoConexion();
  const mesas = useConsulta(api.salon.mesas, {});
  useConsulta(api.cartaPublica.carta, {});
  useConsulta(api.comandas.variantes, puedeCargar ? {} : "skip");

  useEffect(() => {
    if (!conectado || process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const preparar = () => {
      // Lazy chunks, fonts and Clerk's script are not in the page's HTML: the browser knows which ones it used.
      const usados = performance.getEntriesByType("resource").map((r) => r.name);
      const archivos = [...new Set(usados.filter((u) => u.startsWith(`${location.origin}/_next/static/`) || clerkCdn(u)))];
      void navigator.serviceWorker.ready.then((r) => r.active?.postMessage({ tipo: "preparar-mozo", archivos }));
    };
    const primero = window.setTimeout(preparar, 3000);
    const id = window.setInterval(preparar, CADA_MS);
    return () => {
      window.clearTimeout(primero);
      window.clearInterval(id);
    };
  }, [conectado]);

  return <>{puedeCargar && mesas?.filter((m) => m.activa).map((m) => <PrecargaMesa key={m._id} mesaId={m._id} />)}</>;
}

function PrecargaMesa({ mesaId }: { mesaId: string }) {
  useConsulta(api.comandas.mesa, { mesaId });
  return null;
}
