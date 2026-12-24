"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useId, useState } from "react";
import type { BarCopy, MensajesApi } from "@/bars";
import { SinAcceso } from "@/components/acceso/sin-acceso";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPrincipal, botonSecundario } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { botonFila, botonTexto, EncabezadoPanel, Estado, filaPanel, pantallaPanel } from "@/components/panel/piezas";
import { api } from "@/convex/_generated/api";
import type { EstadoPromo } from "@/convex/_lib/promos";
import { accionesDeEstado } from "@/lib/promos-panel/formulario";
import { EditorPromo } from "./formulario-promo";
import { ResumenPromo } from "./resumen-promo";

type Textos = BarCopy["promosPanel"];
export type PromoFila = FunctionReturnType<typeof api.promos.listar>[number];

const TONOS = { activa: "bien", pausada: "atento", borrador: "apagado", vencida: "apagado" } as const;

/** `/panel/promos`: lista plana; crear y editar en el panel lateral, prender y apagar en la fila (`promos.manage`). */
export function PantallaPromos({ textos: t, mensajes, sinAcceso }: { textos: Textos; mensajes: MensajesApi; sinAcceso: BarCopy["acceso"]["sinAcceso"] }) {
  const permisos = useAcceso()?.permisos ?? [];
  if (!permisos.includes("promos.manage")) {
    return <SinAcceso titulo={sinAcceso.titulo} texto={t.sinAcceso} enlace={{ href: "/", label: sinAcceso.volver }} />;
  }
  return <Lista t={t} mensajes={mensajes} verCarta={permisos.includes("products.read")} />;
}

function Lista({ t, mensajes, verCarta }: { t: Textos; mensajes: MensajesApi; verCarta: boolean }) {
  const promos = useQuery(api.promos.listar, {});
  const [abierta, setAbierta] = useState<PromoFila | "nueva" | null>(null);
  const [verVencidas, setVerVencidas] = useState(false);
  /** Lo que se hizo desde el panel lateral y lo cerró (vencer, borrar). */
  const [hecho, setHecho] = useState<string | null>(null);
  const idVencidas = useId();
  const abrir = (p: PromoFila | "nueva") => {
    setHecho(null);
    setAbierta(p);
  };
  // Sin reordenar por estado: la fila no se mueve al prenderla o apagarla.
  const vigentes = promos?.filter((p) => p.estado !== "vencida") ?? [];
  const vencidas = promos?.filter((p) => p.estado === "vencida") ?? [];
  const filas = (lista: PromoFila[]) =>
    lista.map((p) => <FilaPromo key={p.id} p={p} t={t} mensajes={mensajes} onAbrir={() => abrir(p)} />);

  return (
    <div className={pantallaPanel}>
      <EncabezadoPanel titulo={t.titulo} nota={t.intro}>
        <button type="button" className={botonPrincipal} onClick={() => abrir("nueva")}>
          {t.nueva}
        </button>
      </EncabezadoPanel>
      <Avisos error={null} hecho={hecho} />
      {promos === undefined ? (
        <p role="status" className="text-text-muted">
          {t.cargando}
        </p>
      ) : promos.length === 0 ? (
        <p role="status" className="text-text-muted">
          {t.vacio}
        </p>
      ) : (
        <div className="flex flex-col">
          {vigentes.length > 0 && <ul className="flex flex-col border-t border-rule">{filas(vigentes)}</ul>}
          {vencidas.length > 0 && (
            <>
              <button type="button" className={`${botonTexto} self-start`} aria-expanded={verVencidas} aria-controls={idVencidas} onClick={() => setVerVencidas((v) => !v)}>
                {t.vencidas} ({vencidas.length}) <span aria-hidden="true">{verVencidas ? "▴" : "▾"}</span>
              </button>
              <ul id={idVencidas} hidden={!verVencidas} className={verVencidas ? "flex flex-col border-t border-rule" : ""}>
                {filas(vencidas)}
              </ul>
            </>
          )}
        </div>
      )}
      {abierta !== null && (
        <EditorPromo
          key={abierta === "nueva" ? "nueva" : abierta.id}
          promo={abierta === "nueva" ? null : abierta}
          t={t}
          mensajes={mensajes}
          verCarta={verCarta}
          onCerrar={() => setAbierta(null)}
          onHecho={(texto) => {
            setAbierta(null);
            setHecho(texto);
          }}
        />
      )}
    </div>
  );
}

function FilaPromo({ p, t, mensajes, onAbrir }: { p: PromoFila; t: Textos; mensajes: MensajesApi; onAbrir: () => void }) {
  const cambiarEstado = useMutation(api.promos.cambiarEstado);
  const accion = useAccion(mensajes);
  const idResumen = useId();
  const estado = p.estado as EstadoPromo;
  return (
    <li className={`${filaPanel} flex flex-wrap items-center gap-x-4 gap-y-2`}>
      <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
        <button type="button" className={`${botonFila} w-full`} aria-label={t.abrir.replace("{nombre}", () => p.nombre)} aria-describedby={idResumen} onClick={onAbrir}>
          <span className="block font-semibold [overflow-wrap:anywhere]">{p.nombre}</span>
        </button>
        <ResumenPromo id={idResumen} p={p} t={t} />
      </div>
      <div className="flex w-full items-center justify-between gap-4 sm:w-auto sm:justify-end">
        <Estado tono={TONOS[estado]}>{t.estados[estado]}</Estado>
        <BotonEstado
          estado={estado}
          nombre={p.nombre}
          t={t}
          pendiente={accion.pendiente}
          onCambiar={(destino, a) => accion.correr(() => cambiarEstado({ promoId: p.id, estado: destino }), t.hecho[a])}
        />
      </div>
      {/* El cambio de estado se ve en la fila: el aviso queda solo para lectores de pantalla. */}
      <p role="status" className="sr-only">
        {accion.hecho}
      </p>
      {accion.error && (
        <div className="w-full">
          <Avisos error={accion.error} hecho={null} />
        </div>
      )}
    </li>
  );
}

/** Prender y apagar (S11): solo pausar y reanudar. No hay "activar": guardar la promo ya la activa (L10). */
export function BotonEstado({
  estado,
  nombre,
  t,
  pendiente,
  onCambiar,
}: {
  estado: EstadoPromo;
  nombre: string;
  t: Textos;
  pendiente: boolean;
  onCambiar: (destino: EstadoPromo, accion: "pausar" | "reanudar") => void;
}) {
  return accionesDeEstado(estado).map(({ accion, destino }) =>
    accion === "vencer" ? null : (
      <button
        key={accion}
        type="button"
        className={`${botonSecundario} relative z-10 min-w-28`}
        aria-label={`${t.acciones[accion]} ${nombre}`}
        disabled={pendiente}
        onClick={() => onCambiar(destino, accion)}
      >
        {t.acciones[accion]}
      </button>
    ),
  );
}
