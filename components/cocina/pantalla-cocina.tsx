"use client";

import { useMutation, useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import type { BarCopy } from "@/bars";
import { botonPrincipal, botonSecundario, campo, etiqueta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { Vacio } from "@/components/vacio";
import { api } from "@/convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import type { Id } from "@/convex/_generated/dataModel";
import { rellenar } from "@/lib/acceso/personal";
import { useAlmacenado } from "@/lib/cocina/almacen";
import { esDemorado, minutosTranscurridos, pedidosNuevos } from "@/lib/cocina/cola";
import { beep, crearContextoAudio } from "@/lib/cocina/sonido";

type Textos = BarCopy["cocina"];
type Cola = FunctionReturnType<typeof api.cocina.cola>;
type Pedido = Cola["pedidos"][number];
type Item = Pedido["items"][number];

const TODOS = "todos";
const CLAVE_SECTOR = "cocina.sector";
const CLAVE_SONIDO = "cocina.sonido";
const CADA_30S = 30_000;

/**
 * Current time for elapsed and late marks. `null` until mounted: reading the clock during
 * render breaks the production prerender of `/cocina` (Next.js blocking-prerender-current-time).
 */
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

const formatoHora = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit" });

/** `/cocina`: cola de trabajo por sector, sin importes (R1) y sin anular ni borrar (R2). */
export function PantallaCocina({ textos, copy }: { textos: Textos; copy: BarCopy }) {
  const ahora = useAhora();
  const [guardado, guardarSector] = useAlmacenado(CLAVE_SECTOR);
  const [sonidoGuardado, guardarSonido] = useAlmacenado(CLAVE_SONIDO);
  const sonidoActivo = sonidoGuardado === "1";
  const audio = useRef<AudioContext | null>(null);
  const [anuncio, setAnuncio] = useState("");

  // La consulta sin sector da la lista de sectores y la vista "todos".
  const base = useQuery(api.cocina.cola, {});
  const sectorId = base?.sectores.some((s) => s._id === guardado) ? (guardado as Id<"productionSectors">) : null;
  const delSector = useQuery(api.cocina.cola, sectorId === null ? "skip" : { sectorId });
  const cola: Cola | undefined = sectorId === null ? base : delSector;
  const clave = sectorId ?? TODOS;

  // S5: la primera lectura de cada sector es la línea de base; solo lo posterior avisa.
  const visto = useRef<{ clave: string; ids: Set<string> } | null>(null);
  useEffect(() => {
    if (cola === undefined) {
      visto.current = null;
      return;
    }
    const ids = cola.pedidos.map((p) => p._id as string);
    const previos = visto.current?.clave === clave ? visto.current.ids : null;
    const nuevos = pedidosNuevos(previos, ids);
    visto.current = { clave, ids: new Set(ids) };
    if (nuevos.length === 0) return;
    // Evento externo (datos en vivo): se anuncia en pantalla y, si está activo, suena.
    setAnuncio((a) => (a === textos.pedidoNuevo ? `${textos.pedidoNuevo} ` : textos.pedidoNuevo));
    if (sonidoActivo && audio.current) beep(audio.current);
  }, [cola, clave, sonidoActivo, textos.pedidoNuevo]);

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

  return (
    <div className="flex flex-col gap-4 p-4">
      <h1 className="sr-only">{textos.titulo}</h1>
      <div className="flex flex-wrap items-end gap-3">
        {base && (
          <label className={`${etiqueta} min-w-56`}>
            {textos.sector.etiqueta}
            <select className={campo} value={clave} onChange={(e) => guardarSector(e.target.value)}>
              <option value={TODOS}>{textos.sector.todos}</option>
              {base.sectores.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.nombre}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          type="button"
          aria-pressed={sonidoActivo}
          className={sonidoActivo ? botonSecundario : botonPrincipal}
          onClick={alternarSonido}
        >
          {sonidoActivo ? textos.sonido.silenciar : textos.sonido.activar}
        </button>
      </div>
      <p aria-live="polite" role="status" className="sr-only">
        {anuncio}
      </p>

      {cola === undefined ? (
        <p role="status" className="text-text-muted">
          {textos.cargando}
        </p>
      ) : cola.pedidos.length === 0 ? (
        <Vacio {...textos.vacio} />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {cola.pedidos.map((pedido) => (
            <TarjetaPedido
              key={pedido._id}
              pedido={pedido}
              ahora={ahora}
              demora={cola.demoraMinutos}
              textos={textos}
              copy={copy}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function TarjetaPedido({
  pedido,
  ahora,
  demora,
  textos,
  copy,
}: {
  pedido: Pedido;
  ahora: number | null;
  demora: number;
  textos: Textos;
  copy: BarCopy;
}) {
  // Before the clock is read (first render), nothing has elapsed and nothing is late.
  const reloj = ahora ?? pedido.creadoEn;
  const minutos = minutosTranscurridos(pedido.creadoEn, reloj);
  const demorado = pedido.items.some((i) => esDemorado(i, reloj, demora));
  return (
    <li className={`flex flex-col gap-3 rounded-md border-2 bg-surface p-4 ${demorado ? "border-danger" : "border-rule"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="text-2xl font-bold">{textos.canales[pedido.canal]}</p>
        <p className="text-sm font-semibold">{textos.estadosPedido[pedido.estado as keyof Textos["estadosPedido"]]}</p>
      </div>
      <p className="text-text-muted">
        {formatoHora.format(pedido.creadoEn)} · {minutos < 1 ? textos.recien : rellenar(textos.hace, { minutos })}
        {demorado && <span className="ml-2 font-bold text-danger">{textos.demorado}</span>}
      </p>
      <ul className="flex flex-col divide-y divide-rule">
        {pedido.items.map((item) => (
          <FilaItem key={item._id} item={item} demorado={esDemorado(item, reloj, demora)} textos={textos} copy={copy} />
        ))}
      </ul>
    </li>
  );
}

function FilaItem({ item, demorado, textos, copy }: { item: Item; demorado: boolean; textos: Textos; copy: BarCopy }) {
  const preparar = useMutation(api.orders.prepararItem);
  const accion = useAccion(copy.erroresApi);
  const siguiente = item.anulado
    ? null
    : item.estadoPreparacion === "pendiente"
      ? ({ estado: "en_preparacion", texto: textos.acciones.preparar } as const)
      : item.estadoPreparacion === "en_preparacion"
        ? ({ estado: "listo", texto: textos.acciones.listo } as const)
        : null;

  return (
    <li className={`flex flex-col gap-2 py-3 ${demorado ? "text-danger" : ""}`}>
      <div className={item.anulado ? "line-through" : ""}>
        <p className="text-lg font-semibold">
          {item.cantidad} × {item.nombre}
        </p>
        {item.variantes.map((v) => (
          <p key={`${v.grupo}:${v.opcion}`} className="text-sm">
            {v.grupo}: {v.opcion}
          </p>
        ))}
        {item.notas && (
          <p className="text-sm italic">
            {textos.nota}: {item.notas}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
        <span className="rounded-md border border-rule px-2 py-1">{textos.estadosItem[item.estadoPreparacion]}</span>
        {item.agregado && <span className="rounded-md border border-info px-2 py-1 text-info">{textos.agregado}</span>}
        {item.anulado && (
          <span className="text-danger">
            {textos.anulado}
            {item.motivoAnulacion ? `: ${item.motivoAnulacion}` : ""}
          </span>
        )}
        {demorado && <span className="font-bold">{textos.demorado}</span>}
      </div>
      {siguiente && (
        <button
          type="button"
          className={`${botonPrincipal} min-h-14 text-lg`}
          disabled={accion.pendiente}
          onClick={() => accion.correr(() => preparar({ itemId: item._id, estado: siguiente.estado }), "")}
        >
          {siguiente.texto}
        </button>
      )}
      <Avisos error={accion.error} hecho={null} />
    </li>
  );
}
