"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { MensajesApi } from "@/bars";
import { botonPeligro, botonPrincipal, botonSecundario, botonSeleccionado } from "@/components/acceso/estilos";
import { useAcceso } from "@/components/acceso/contexto";
import { SelectorMotivo } from "@/components/motivos/selector-motivo";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useAlmacenado } from "@/lib/cocina/almacen";
import { pedidosNuevos } from "@/lib/cocina/cola";
import { beep, crearContextoAudio } from "@/lib/cocina/sonido";
import { MOTIVOS_RECHAZO } from "@/lib/motivos/motivos";
import {
  AVISO_SOLO_LECTURA,
  type ClaveSeccion,
  accionesCobro,
  accionesDe,
  etiquetaRetiro,
  pestanasVisibles,
  precioTexto,
  puedeActuar,
  tiempoTranscurrido,
} from "@/lib/pedidos-takeaway/logica";

type Cola = FunctionReturnType<typeof api.takeawayPanel.cola>;
type Pedido = Cola["pendiente"][number];

const CLAVE_SONIDO = "pedidos.sonido";
const CADA_30S = 30_000;
const AVISO_HECHO_MS = 5_000;

/** Reloj para los tiempos transcurridos; `null` hasta montar (Date.now() en render rompe el prerender). */
function useAhora(): number | null {
  const [ahora, setAhora] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setAhora(Date.now());
    const primero = setTimeout(tick, 0);
    const id = setInterval(tick, CADA_30S);
    return () => {
      clearTimeout(primero);
      clearInterval(id);
    };
  }, []);
  return ahora;
}

/** `/panel/pedidos`: cola de take away por estado, con aviso sonoro (S8) y pausa (S9). */
export function PantallaPedidos({ zonaHoraria, mensajes }: { zonaHoraria: string; mensajes: MensajesApi }) {
  const acceso = useAcceso();
  const puedeGestionar = acceso ? puedeActuar(acceso.permisos) : false;
  const puedeConfigurar = acceso?.permisos.includes("settings.manage") ?? false;
  const ahora = useAhora();
  const cola = useQuery(api.takeawayPanel.cola, {});
  const [sonidoGuardado, guardarSonido] = useAlmacenado(CLAVE_SONIDO);
  const sonidoActivo = sonidoGuardado === "1";
  const audio = useRef<AudioContext | null>(null);
  const [anuncio, setAnuncio] = useState("");
  const [pestana, setPestana] = useState<ClaveSeccion>("listo");
  // The card unmounts when its order changes section, so the confirmation lives here (S10).
  const [hecho, setHecho] = useState<string | null>(null);
  useEffect(() => {
    if (hecho === null) return;
    const id = setTimeout(() => setHecho(null), AVISO_HECHO_MS);
    return () => clearTimeout(id);
  }, [hecho]);

  // La primera lectura es la línea de base; solo los recibidos posteriores avisan.
  const visto = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (cola === undefined) return;
    const ids = cola.pendiente.map((p) => p._id as string);
    const nuevos = pedidosNuevos(visto.current, ids);
    visto.current = new Set(ids);
    if (nuevos.length === 0) return;
    setAnuncio((a) => (a === "Pedido nuevo" ? "Pedido nuevo " : "Pedido nuevo"));
    if (sonidoActivo && audio.current) beep(audio.current);
  }, [cola, sonidoActivo]);

  function alternarSonido() {
    if (sonidoActivo) {
      guardarSonido("0");
      return;
    }
    audio.current ??= crearContextoAudio();
    if (audio.current) beep(audio.current);
    guardarSonido("1");
  }

  // Sonido recordado de una visita anterior: el navegador exige un gesto para audio.
  useEffect(() => {
    if (!sonidoActivo) return;
    const habilitar = () => {
      audio.current ??= crearContextoAudio();
      void audio.current?.resume();
    };
    window.addEventListener("pointerdown", habilitar, { once: true });
    return () => window.removeEventListener("pointerdown", habilitar);
  }, [sonidoActivo]);

  // "Para revisar" can disappear while selected: fall back to the first tab.
  const pestanaActiva: ClaveSeccion = pestana === "revision" && (cola?.revision.length ?? 0) === 0 ? "listo" : pestana;

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-ornament/50 pb-3">
        <h1 className="cartel text-4xl">Pedidos take away</h1>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            aria-pressed={sonidoActivo}
            className={sonidoActivo ? botonSecundario : botonPrincipal}
            onClick={alternarSonido}
          >
            {sonidoActivo ? "Silenciar aviso" : "Activar aviso sonoro"}
          </button>
          {puedeConfigurar && (
            <Link href="/panel/pedidos/configuracion" className={botonSecundario}>
              Configurar take away
            </Link>
          )}
        </div>
      </div>
      {acceso && !puedeGestionar && (
        <p role="note" className="kraft px-4 py-3 font-semibold">
          {AVISO_SOLO_LECTURA}
        </p>
      )}
      <PausaTakeAway puedeGestionar={puedeGestionar} mensajes={mensajes} />
      <Avisos error={null} hecho={hecho} />
      <p aria-live="polite" role="status" className="sr-only">
        {anuncio}
      </p>

      {cola === undefined ? (
        <p role="status" className="text-text-muted">
          Cargando pedidos…
        </p>
      ) : (
        <>
          <div role="tablist" aria-label="Estado de los pedidos" className="flex gap-2 overflow-x-auto pb-1 lg:hidden">
            {pestanasVisibles({ revision: cola.revision.length }).map((s) => (
              <button
                key={s.clave}
                type="button"
                role="tab"
                aria-selected={pestanaActiva === s.clave}
                className={`${pestanaActiva === s.clave ? botonSeleccionado : botonSecundario} shrink-0 rounded-full px-5 tabular-nums`}
                onClick={() => setPestana(s.clave)}
              >
                {s.titulo} ({cola[s.clave].length})
              </button>
            ))}
          </div>
          <div className="grid items-start gap-6 lg:grid-cols-2 xl:grid-cols-4">
            {pestanasVisibles({ revision: cola.revision.length }).map((s) => (
              <section
                key={s.clave}
                aria-labelledby={`sec-${s.clave}`}
                className={`${pestanaActiva === s.clave ? "flex" : "hidden"} flex-col gap-4 lg:flex`}
              >
                <h2 id={`sec-${s.clave}`} className={`cartel border-b border-ornament/50 pb-2 text-xl ${s.clave === "revision" ? "text-danger" : ""}`}>
                  {s.titulo} ({cola[s.clave].length})
                </h2>
                {cola[s.clave].length === 0 ? (
                  <p className="text-text-muted">{s.vacio}</p>
                ) : (
                  <ul className="flex flex-col gap-4">
                    {cola[s.clave].map((p) => (
                      <TarjetaPedido
                        key={`${s.clave}-${p._id}`}
                        pedido={p}
                        ahora={ahora}
                        zonaHoraria={zonaHoraria}
                        puedeGestionar={puedeGestionar}
                        mensajes={mensajes}
                        onHecho={setHecho}
                      />
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function PausaTakeAway({ puedeGestionar, mensajes }: { puedeGestionar: boolean; mensajes: MensajesApi }) {
  const config = useQuery(api.takeaway.configuracion, {});
  const cambiar = useMutation(api.takeaway.cambiarPausa);
  const accion = useAccion(mensajes);
  if (config === undefined) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 papel px-5 py-4">
      <p className={`font-semibold ${config.pausado ? "text-danger" : "text-success"}`} role="status">
        {config.pausado ? "Take away pausado: no se reciben pedidos." : "Take away activo."}
      </p>
      {puedeGestionar && (
        <button
          type="button"
          className={config.pausado ? botonPrincipal : botonPeligro}
          disabled={accion.pendiente}
          onClick={() => accion.correr(() => cambiar({ pausado: !config.pausado }), "")}
        >
          {config.pausado ? "Reanudar take away" : "Pausar take away"}
        </button>
      )}
      <Avisos error={accion.error} hecho={null} />
    </div>
  );
}

function TarjetaPedido({
  pedido,
  ahora,
  zonaHoraria,
  puedeGestionar,
  mensajes,
  onHecho,
}: {
  pedido: Pedido;
  ahora: number | null;
  zonaHoraria: string;
  puedeGestionar: boolean;
  mensajes: MensajesApi;
  onHecho: (mensaje: string) => void;
}) {
  const aceptar = useMutation(api.takeawayPanel.aceptar);
  const rechazar = useMutation(api.takeawayPanel.rechazar);
  const entregar = useMutation(api.takeawayPanel.entregarYCobrar);
  const accion = useAccion(mensajes);
  const [rechazando, setRechazando] = useState(false);
  const [motivo, setMotivo] = useState<string | null>(null);
  const id: Id<"orders"> = pedido._id;
  const online = pedido.pago === "online";
  const acciones = accionesDe(pedido, puedeGestionar);

  return (
    <li className={`papel flex flex-col gap-3 p-5 ${pedido.revision ? "border-2 border-danger" : ""}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="cartel text-xl">{pedido.nombre}</p>
        <p className="text-sm text-text-muted">{ahora === null ? "" : tiempoTranscurrido(pedido.creadoEn, ahora)}</p>
      </div>
      {pedido.telefono !== null && (
        <a href={`tel:${pedido.telefono}`} className="font-semibold underline">
          {pedido.telefono}
        </a>
      )}
      {pedido.redSocial !== null && (
        <p>
          <span className="font-semibold">Instagram / Facebook:</span> {pedido.redSocial}
        </p>
      )}
      {pedido.telefono === null && pedido.redSocial === null && (
        <p className="text-sm text-text-muted">Sin datos de contacto.</p>
      )}
      <p>
        <span className="font-semibold">Retiro:</span> {etiquetaRetiro(pedido, zonaHoraria)}
      </p>
      {pedido.revision && <p className="font-semibold text-danger">No se retiró al cierre: revisalo.</p>}
      <ul className="flex flex-col divide-y divide-rule border-y border-rule">
        {pedido.items.map((item, i) => (
          <li key={i} className="py-2">
            <p className="font-semibold">
              {item.cantidad} × {item.nombre}
            </p>
            {item.variantes.map((v) => (
              <p key={v} className="text-sm">
                {v}
              </p>
            ))}
            {item.notas && <p className="text-sm italic">Nota: {item.notas}</p>}
          </li>
        ))}
      </ul>
      {"total" in pedido && typeof pedido.total === "number" && <p className="font-sans text-lg font-bold tabular-nums">Total: {precioTexto(pedido.total)}</p>}
      {online && <p className="font-semibold">Pagado online</p>}

      {acciones.length > 0 && !rechazando && (
        <div className="mt-1 flex flex-wrap gap-3">
          {acciones.includes("aceptar") && (
            <button
              type="button"
              className={botonPrincipal}
              disabled={accion.pendiente}
              onClick={async () => {
                if (await accion.correr(() => aceptar({ orderId: id }), "")) onHecho("Pedido aceptado");
              }}
            >
              Aceptar
            </button>
          )}
          {acciones.includes("entregar") &&
            accionesCobro(online).map((c) => (
              <button
                key={c.etiqueta}
                type="button"
                className={botonPrincipal}
                disabled={accion.pendiente}
                onClick={async () => {
                  const medio = c.medio;
                  if (await accion.correr(() => entregar(medio ? { orderId: id, medio } : { orderId: id }), "")) {
                    onHecho("Pedido entregado");
                  }
                }}
              >
                {c.etiqueta}
              </button>
            ))}
          {acciones.includes("rechazar") && (
            <button type="button" className={botonPeligro} disabled={accion.pendiente} onClick={() => setRechazando(true)}>
              Rechazar
            </button>
          )}
        </div>
      )}
      {rechazando && (
        <form
          className="mt-1 flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (motivo === null) return;
            const m = motivo;
            if (await accion.correr(() => rechazar({ orderId: id, motivo: m }), "")) {
              setRechazando(false);
              onHecho("Pedido rechazado");
            }
          }}
        >
          <SelectorMotivo motivos={MOTIVOS_RECHAZO} legend="Motivo del rechazo" onChange={setMotivo} />
          {online && <p className="font-semibold">El pedido ya está pagado: se devuelve el total por Mercado Pago.</p>}
          <div className="flex flex-wrap gap-3">
            <button type="submit" className={botonPeligro} disabled={accion.pendiente || motivo === null}>
              Confirmar rechazo
            </button>
            <button
              type="button"
              className={botonSecundario}
              onClick={() => {
                // The picker unmounts and forgets its choice: drop the stale motivo too.
                setMotivo(null);
                setRechazando(false);
              }}
            >
              Volver
            </button>
          </div>
        </form>
      )}
      <Avisos error={accion.error} hecho={null} />
    </li>
  );
}
