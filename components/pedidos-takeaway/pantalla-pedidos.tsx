"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { MensajesApi } from "@/bars";
import { botonPeligro, botonPrincipal, botonSecundario } from "@/components/acceso/estilos";
import { useAcceso } from "@/components/acceso/contexto";
import { SelectorMotivo } from "@/components/motivos/selector-motivo";
import { Menu } from "@/components/panel/menu";
import {
  EncabezadoPanel,
  EncabezadoSeccion,
  Estado,
  PestanasVista,
  Ventana,
  botonTexto,
  botonTextoPeligro,
  filaPanel,
  pantallaPanel,
} from "@/components/panel/piezas";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { mensajeDeError } from "@/lib/acceso/errores";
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
  // The row unmounts when its order changes section, so the confirmation lives here (S10).
  const [hecho, setHecho] = useState<string | null>(null);
  // Same for an error whose row is gone by the time it arrives (e.g. the customer cancelled).
  const [fallo, setFallo] = useState<{ fila: string; mensaje: string } | null>(null);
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
  const secciones = pestanasVisibles({ revision: cola?.revision.length ?? 0 });
  // While the row is still there it shows the error itself.
  const falloSinFila =
    fallo !== null && cola !== undefined && !secciones.some((s) => cola[s.clave].some((p) => `${s.clave}-${p._id}` === fallo.fila))
      ? fallo.mensaje
      : null;

  function alHecho(mensaje: string) {
    setFallo(null);
    setHecho(mensaje);
  }

  return (
    <div className={pantallaPanel}>
      <EncabezadoPanel titulo="Pedidos take away">
        <button
          type="button"
          aria-pressed={sonidoActivo}
          className={sonidoActivo ? botonTexto : botonSecundario}
          onClick={alternarSonido}
        >
          {sonidoActivo ? "Silenciar aviso" : "Activar aviso sonoro"}
        </button>
        {puedeConfigurar && (
          <Link href="/panel/pedidos/configuracion" className={botonTexto}>
            Configurar take away
          </Link>
        )}
      </EncabezadoPanel>
      {acceso && !puedeGestionar && (
        <p role="note" className="text-text-muted">
          {AVISO_SOLO_LECTURA}
        </p>
      )}
      <PausaTakeAway puedeGestionar={puedeGestionar} mensajes={mensajes} />
      <Avisos error={falloSinFila} hecho={hecho} />
      <p aria-live="polite" role="status" className="sr-only">
        {anuncio}
      </p>

      {cola === undefined ? (
        <p role="status" className="text-text-muted">
          Cargando pedidos…
        </p>
      ) : (
        <>
          <div className="lg:hidden">
            <PestanasVista
              etiqueta="Estado de los pedidos"
              valor={pestanaActiva}
              onCambio={setPestana}
              opciones={secciones.map((s) => ({
                valor: s.clave,
                texto: (
                  <span className={`tabular-nums ${s.clave === "revision" ? "text-danger" : ""}`}>
                    {s.titulo} ({cola[s.clave].length})
                  </span>
                ),
              }))}
            />
          </div>
          <div className="flex flex-col gap-8">
            {secciones.map((s) => (
              <section
                key={s.clave}
                aria-labelledby={`sec-${s.clave}`}
                className={`${pestanaActiva === s.clave ? "flex" : "hidden"} @container flex-col lg:flex`}
              >
                {/* En el celular la pestaña activa ya dice el título. */}
                <div className="sr-only lg:not-sr-only">
                  <EncabezadoSeccion
                    id={`sec-${s.clave}`}
                    titulo={<span className={s.clave === "revision" ? "text-danger" : ""}>{s.titulo}</span>}
                    detalle={cola[s.clave].length}
                  />
                </div>
                {cola[s.clave].length === 0 ? (
                  <p className="py-4 text-text-muted">{s.vacio}</p>
                ) : (
                  <ul className="flex flex-col">
                    {cola[s.clave].map((p) => {
                      const fila = `${s.clave}-${p._id}`;
                      return (
                        <FilaPedido
                          key={fila}
                          pedido={p}
                          ahora={ahora}
                          zonaHoraria={zonaHoraria}
                          puedeGestionar={puedeGestionar}
                          mensajes={mensajes}
                          onHecho={alHecho}
                          onFallo={(mensaje) => setFallo({ fila, mensaje: `${p.nombre}: ${mensaje}` })}
                        />
                      );
                    })}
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
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <p role="status">
        <Estado tono={config.pausado ? "mal" : "bien"}>
          {config.pausado ? "Take away pausado: no se reciben pedidos." : "Take away activo."}
        </Estado>
      </p>
      {puedeGestionar && (
        <button
          type="button"
          className={config.pausado ? botonSecundario : botonTextoPeligro}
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

function FilaPedido({
  pedido,
  ahora,
  zonaHoraria,
  puedeGestionar,
  mensajes,
  onHecho,
  onFallo,
}: {
  pedido: Pedido;
  ahora: number | null;
  zonaHoraria: string;
  puedeGestionar: boolean;
  mensajes: MensajesApi;
  onHecho: (mensaje: string) => void;
  onFallo: (mensaje: string) => void;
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
  const total = "total" in pedido && typeof pedido.total === "number" ? pedido.total : null;

  async function correr(mutacion: () => Promise<unknown>, hecho: string) {
    const ok = await accion.correr(
      () =>
        mutacion().catch((e: unknown) => {
          onFallo(mensajeDeError(e, mensajes));
          throw e;
        }),
      "",
    );
    if (ok) onHecho(hecho);
    return ok;
  }

  const cobrar = (medio: "efectivo" | "transferencia" | undefined) =>
    void correr(() => entregar(medio ? { orderId: id, medio } : { orderId: id }), "Pedido entregado");

  function cerrarRechazo() {
    // The picker unmounts and forgets its choice: drop the stale motivo too.
    setMotivo(null);
    setRechazando(false);
  }

  return (
    <li
      className={`${filaPanel} grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-2 @3xl:grid-cols-[13rem_minmax(0,1fr)_8rem_12rem]`}
    >
      <div className="col-span-2 min-w-0 [overflow-wrap:anywhere] @3xl:col-span-1">
        <p className="cartel text-xl">{pedido.nombre}</p>
        <p className="font-semibold">
          <span className="sr-only">Retiro: </span>
          <span className="cifras">{etiquetaRetiro(pedido, zonaHoraria)}</span>
          {ahora !== null && <span className="text-sm font-normal text-text-muted"> · {tiempoTranscurrido(pedido.creadoEn, ahora)}</span>}
        </p>
        {pedido.telefono !== null && (
          <a href={`tel:${pedido.telefono}`} className="inline-flex min-h-11 items-center text-sm text-text-muted underline underline-offset-4">
            {pedido.telefono}
          </a>
        )}
        {pedido.redSocial !== null && <p className="text-sm text-text-muted">Instagram / Facebook: {pedido.redSocial}</p>}
        {pedido.revision && <Estado tono="mal">No se retiró al cierre: revisalo.</Estado>}
      </div>
      <ul className="col-span-2 flex min-w-0 flex-col gap-1 [overflow-wrap:anywhere] @3xl:col-span-1">
        {pedido.items.map((item, i) => (
          <li key={i}>
            <p className="font-semibold">
              {item.cantidad} × {item.nombre}
            </p>
            {item.variantes.length > 0 && <p className="text-sm text-text-muted">{item.variantes.join(" · ")}</p>}
            {item.notas && <p className="text-sm italic">Nota: {item.notas}</p>}
          </li>
        ))}
      </ul>
      <div className="@3xl:text-right">
        {total !== null && <p className="cifras text-lg font-bold">{precioTexto(total)}</p>}
        <Estado tono={online ? "bien" : "atento"}>{online ? "Pagado online" : "A cobrar"}</Estado>
      </div>
      {/* A la derecha siempre: los menús se abren hacia la izquierda. */}
      <div className="flex items-center gap-2 self-center justify-self-end @3xl:self-start">
        {acciones.includes("aceptar") && (
          <button
            type="button"
            className={botonPrincipal}
            disabled={accion.pendiente}
            onClick={() => void correr(() => aceptar({ orderId: id }), "Pedido aceptado")}
          >
            Aceptar
          </button>
        )}
        {acciones.includes("entregar") &&
          (online ? (
            accionesCobro(online).map((c) => (
              <button key={c.etiqueta} type="button" className={botonPrincipal} disabled={accion.pendiente} onClick={() => cobrar(c.medio)}>
                {c.etiqueta}
              </button>
            ))
          ) : (
            <Menu
              etiqueta={`Cobrar a ${pedido.nombre}`}
              claseBoton={botonPrincipal}
              deshabilitado={accion.pendiente}
              opciones={accionesCobro(online).map((c) => ({ texto: c.etiqueta, alElegir: () => cobrar(c.medio) }))}
            >
              Cobrar <span aria-hidden="true">▾</span>
            </Menu>
          ))}
        {acciones.includes("rechazar") && (
          <Menu
            etiqueta={`Opciones del pedido de ${pedido.nombre}`}
            claseBoton={`${botonTexto} min-w-11 justify-center text-xl`}
            deshabilitado={accion.pendiente}
            opciones={[{ texto: "Rechazar", peligro: true, alElegir: () => setRechazando(true) }]}
          >
            <span aria-hidden="true">⋯</span>
          </Menu>
        )}
      </div>
      {rechazando ? (
        <Ventana titulo={`Rechazar el pedido de ${pedido.nombre}`} alCerrar={cerrarRechazo}>
          <form
            className="flex flex-col gap-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (motivo === null) return;
              const m = motivo;
              if (await correr(() => rechazar({ orderId: id, motivo: m }), "Pedido rechazado")) cerrarRechazo();
            }}
          >
            <SelectorMotivo motivos={MOTIVOS_RECHAZO} legend="Motivo del rechazo" onChange={setMotivo} />
            {online && <p className="font-semibold">El pedido ya está pagado: se devuelve el total por Mercado Pago.</p>}
            <Avisos error={accion.error} hecho={null} />
            <div className="flex flex-wrap justify-between gap-3">
              <button type="button" className={botonSecundario} onClick={cerrarRechazo}>
                Volver
              </button>
              <button type="submit" className={botonPeligro} disabled={accion.pendiente || motivo === null}>
                Confirmar rechazo
              </button>
            </div>
          </form>
        </Ventana>
      ) : (
        accion.error && (
          <div className="col-span-full">
            <Avisos error={accion.error} hecho={null} />
          </div>
        )
      )}
    </li>
  );
}
