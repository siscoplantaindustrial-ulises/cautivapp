"use client";

import { useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { botonSecundario } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { useAcceso } from "@/components/acceso/contexto";
import { api } from "@/convex/_generated/api";
import type { MensajesApi } from "@/bars";

/** The bridge reports every 30 s; this much silence means it is switched off or not running. */
const SIN_SENAL_MS = 90_000;
/** A ticket waiting longer than this is stuck. */
const TRABADO_MS = 60_000;

const hora = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit" });

/** Kitchen printer on `/cocina`: says when it is not printing and reprints. Renders nothing without a printer. */
export function AvisoImpresora({ mensajes }: { mensajes: MensajesApi }) {
  const acceso = useAcceso();
  const puede = acceso?.permisos.includes("orders.prepare") ?? false;
  return puede ? <Impresora mensajes={mensajes} /> : null;
}

function Impresora({ mensajes }: { mensajes: MensajesApi }) {
  const estado = useQuery(api.impresion.estado, {});
  const reimprimir = useMutation(api.impresion.reimprimir);
  const { correr, pendiente, error, hecho } = useAccion(mensajes);
  const [ahora, setAhora] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setAhora(Date.now());
    const primero = setTimeout(tick, 0);
    const id = setInterval(tick, 10_000);
    return () => {
      clearTimeout(primero);
      clearInterval(id);
    };
  }, []);
  if (!estado || ahora === null) return null;

  const sinSenal = estado.ultimoUsoEn === null || ahora - estado.ultimoUsoEn > SIN_SENAL_MS;
  const trabados = estado.recientes.filter((t) => !t.impreso && ahora - t.creadoEn > TRABADO_MS).length;
  const enEspera = estado.recientes.filter((t) => !t.impreso).length;
  // Switched off on a closed day is normal: it only matters once something is waiting.
  const problema = sinSenal
    ? enEspera > 0
      ? "La impresora está apagada y hay comandas esperando: abrí «Encender impresora» en la PC."
      : null
    : (estado.error ?? (trabados > 0 ? "Hay comandas sin imprimir." : null));

  return (
    <section className="flex flex-col gap-2 px-4 pt-3 sm:px-6">
      <p className="font-semibold">{sinSenal ? "Impresora apagada" : "Impresora encendida"}</p>
      {problema && (
        <p role="alert" className="papel p-3 font-semibold text-danger">
          {problema}
        </p>
      )}
      {estado.recientes.length > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">Comandas impresas</summary>
          <Avisos error={error} hecho={hecho} />
          <ul className="flex flex-col gap-2">
            {estado.recientes.map((t) => (
              <li key={t._id} className="papel flex flex-wrap items-center gap-2 p-3">
                <span className="flex-1">
                  {hora.format(t.creadoEn)} · {t.mesa === null ? "Sin mesa" : `Mesa ${t.mesa}`}
                  {t.tipo === "anulacion" ? " · anulación" : ""}
                  {t.impreso ? "" : " · en espera"}
                </span>
                <button type="button" className={botonSecundario} disabled={pendiente} onClick={() => void correr(() => reimprimir({ trabajoId: t._id }), "Enviada a la impresora.")}>
                  Reimprimir
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
