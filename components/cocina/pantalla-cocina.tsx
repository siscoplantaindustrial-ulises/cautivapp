"use client";

import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useEffect, useRef, useState } from "react";
import type { BarCopy } from "@/bars";
import { botonPrincipal, botonSecundario, botonSeleccionado, insigniaAcento } from "@/components/acceso/estilos";
import { EtiquetaLibre } from "@/components/cuenta/etiqueta-libre";
import { Portada } from "@/components/portada";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { Vacio } from "@/components/vacio";
import { api } from "@/convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import type { Id } from "@/convex/_generated/dataModel";
import { useAlmacenado } from "@/lib/cocina/almacen";
import { TEXTOS_SIN_CONEXION } from "@/bars/la-cautiva/textos-sin-conexion";
import { agruparPorMesa, esDemorado, haceMinutos, minutosTranscurridos, pedidosNuevos } from "@/lib/cocina/cola";
import { beep, crearContextoAudio } from "@/lib/cocina/sonido";
import { LimiteError } from "./limite-error";
import { TEXTOS_COCINA_EXTRA as extra } from "./textos";
import { VentanaAvisos } from "./ventana-avisos";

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

/** Pills on the cream cards: pendiente outlined, en preparación amber, listo success-tinted. */
const INSIGNIA: Record<string, string> = {
  pendiente: "border border-ornament bg-transparent text-text",
  en_preparacion: insigniaAcento,
  listo: "border border-success/50 bg-success/15 text-success",
};

const formatoHora = new Intl.DateTimeFormat("es-AR", {
  hour: "2-digit",
  minute: "2-digit",
});

/**
 * K11: a second device already moved the item (or the order): the server answers INVALID_TRANSITION
 * and the live queue is about to show it. It is not an error for the cook, so it is ignored.
 */
async function ignorandoYaMovido(accion: () => Promise<unknown>) {
  try {
    await accion();
  } catch (e) {
    const data: unknown = e instanceof ConvexError ? e.data : null;
    if (typeof data === "object" && data !== null && (data as { code?: unknown }).code === "INVALID_TRANSITION") return;
    throw e;
  }
}

/** `/cocina`: cola de trabajo por sector, sin importes (R1) y sin anular ni borrar (R2). */
export function PantallaCocina(props: { textos: Textos; copy: BarCopy; foto?: string }) {
  return (
    <LimiteError mensaje={extra.errorCola.mensaje} reintentar={extra.errorCola.reintentar}>
      <ContenidoCocina {...props} />
    </LimiteError>
  );
}

function ContenidoCocina({ textos, copy, foto }: { textos: Textos; copy: BarCopy; foto?: string }) {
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
    <div className="flex flex-col gap-6 p-4 md:p-6">
      <Portada foto={foto} titulo={textos.titulo} nivel={1} className="min-h-32! pt-10! sm:min-h-32!" />
      <div className="flex flex-wrap items-center gap-3 border-b border-ornament/40 pb-5">
        {base && (
          <div role="group" aria-label={extra.sectorGrupo} className="flex flex-wrap gap-2">
            {[{ id: TODOS, nombre: extra.sectorTodos }, ...base.sectores.map((s) => ({ id: s._id as string, nombre: s.nombre }))].map(
              (s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={clave === s.id}
                  className={`${clave === s.id ? botonSeleccionado : botonSecundario} min-h-12 rounded-full px-6`}
                  onClick={() => guardarSector(s.id)}
                >
                  {s.nombre}
                </button>
              ),
            )}
          </div>
        )}
        <button
          type="button"
          aria-pressed={sonidoActivo}
          className={`${sonidoActivo ? botonSecundario : botonPrincipal} rounded-full px-6`}
          onClick={alternarSonido}
        >
          {sonidoActivo ? textos.sonido.silenciar : textos.sonido.activar}
        </button>
        <VentanaAvisos pedidos={cola?.pedidos} textos={textos} />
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
        <ul className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {agruparPorMesa(cola.pedidos).map((grupo) => (
            <TarjetaMesa
              key={grupo.clave}
              pedidos={grupo.pedidos}
              sectorId={sectorId}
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

/** One card per table with all its comandas, oldest first; take-away and vianda orders get a card of their own. */
function TarjetaMesa({ pedidos, ...resto }: { pedidos: Pedido[] } & Omit<Parameters<typeof Comanda>[0], "pedido">) {
  const { ahora, demora, textos } = resto;
  const [primero] = pedidos;
  const demorado = pedidos.some((p) => p.items.some((i) => esDemorado(i, ahora ?? p.creadoEn, demora)));
  const titulo = primero.cliente ?? (primero.mesa === null ? null : `${textos.canales.mesa} ${primero.mesa}`);
  return (
    <li data-clima="dia" className={`papel flex flex-col p-5 ${demorado ? "border-2 border-danger" : ""}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 pb-3">
        <div>
          {/* K2: a mesa order shows its table number; take-away and vianda show the customer's name. */}
          {titulo && <p className="cartel text-3xl break-words [overflow-wrap:anywhere]">{titulo}</p>}
          <p className={titulo ? "rotulo text-text-muted" : "cartel text-3xl"}>{textos.canales[primero.canal]}</p>
        </div>
        {pedidos.length > 1 && (
          <p className="rotulo text-text-muted">
            {pedidos.length} {extra.comandas}
          </p>
        )}
      </div>
      <ul className="flex flex-col gap-5">
        {pedidos.map((pedido) => (
          <Comanda key={pedido._id} pedido={pedido} {...resto} />
        ))}
      </ul>
    </li>
  );
}

function Comanda({
  pedido,
  sectorId,
  ahora,
  demora,
  textos,
  copy,
}: {
  pedido: Pedido;
  sectorId: Id<"productionSectors"> | null;
  ahora: number | null;
  demora: number;
  textos: Textos;
  copy: BarCopy;
}) {
  // Before the clock is read (first render), nothing has elapsed and nothing is late.
  const reloj = ahora ?? pedido.creadoEn;
  const minutos = minutosTranscurridos(pedido.creadoEn, reloj);
  const demorado = pedido.items.some((i) => esDemorado(i, reloj, demora));
  const empezarTodo = useMutation(api.cocina.empezarTodo);
  const todoListo = useMutation(api.cocina.todoListo);
  const accion = useAccion(copy.erroresApi);
  const [confirmando, setConfirmando] = useState(false);
  const vivos = pedido.items.filter((i) => !i.anulado);
  const hayPendientes = vivos.some((i) => i.estadoPreparacion === "pendiente");
  const hayPorHacer = vivos.some((i) => i.estadoPreparacion === "pendiente" || i.estadoPreparacion === "en_preparacion");
  const args = { orderId: pedido._id, ...(sectorId === null ? {} : { sectorId }) };
  const hora = formatoHora.format(pedido.creadoEn);
  return (
    <li aria-label={`${extra.comanda} ${hora}`} className="flex flex-col gap-3 border-t-2 border-ornament pt-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="font-sans text-text-muted tabular-nums">
          {hora} · {minutos < 1 ? textos.recien : haceMinutos(minutos)}
          {demorado && (
            <span className="ml-3 inline-block rounded-full border-2 border-danger px-3 py-0.5 text-sm font-bold text-danger">
              {textos.demorado}
            </span>
          )}
        </p>
        <p className="rotulo text-text-muted">{textos.estadosPedido[pedido.estado as keyof Textos["estadosPedido"]]}</p>
      </div>
      {/* modo-offline: it waited on the waiter's phone; the kitchen may already know it by word. */}
      {pedido.tomadaEn !== null && <p className="font-semibold">{TEXTOS_SIN_CONEXION.tomadaAntes(formatoHora.format(pedido.tomadaEn))}</p>}
      {hayPorHacer && (
        <div className="flex flex-wrap gap-2">
          {hayPendientes && (
            <button
              type="button"
              className={`${botonSecundario} min-h-14 flex-1 text-lg`}
              disabled={accion.pendiente}
              onClick={() => accion.correr(() => ignorandoYaMovido(() => empezarTodo(args)), "")}
            >
              {extra.acciones.empezarTodo}
            </button>
          )}
          {!confirmando && (
            <button
              type="button"
              className={`${botonPrincipal} min-h-14 flex-1 text-lg`}
              disabled={accion.pendiente}
              onClick={() => setConfirmando(true)}
            >
              {extra.acciones.todoListo}
            </button>
          )}
        </div>
      )}
      {hayPorHacer && confirmando && (
        // K7 K8: the bulk action asks first; in "todos" it says it reaches every sector.
        <div role="group" aria-label={extra.confirmarTodo.pregunta} className="flex flex-col gap-2 rounded border border-ornament p-3">
          <p className="font-semibold">{extra.confirmarTodo.pregunta}</p>
          <p className="text-sm">{sectorId === null ? extra.confirmarTodo.todosLosSectores : extra.confirmarTodo.unSector}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={`${botonPrincipal} min-h-14 flex-1 text-lg`}
              disabled={accion.pendiente}
              onClick={async () => {
                setConfirmando(false);
                await accion.correr(() => ignorandoYaMovido(() => todoListo(args)), "");
              }}
            >
              {extra.confirmarTodo.confirmar}
            </button>
            <button type="button" className={`${botonSecundario} min-h-14 flex-1 text-lg`} onClick={() => setConfirmando(false)}>
              {extra.confirmarTodo.cancelar}
            </button>
          </div>
        </div>
      )}
      <Avisos error={accion.error} hecho={null} />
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
  // S4: from pendiente the item can go straight to "Listo" (forward action, primary) or start first.
  const acciones: { estado: "en_preparacion" | "listo"; texto: string; principal: boolean }[] = item.anulado
    ? []
    : item.estadoPreparacion === "pendiente"
      ? [
          { estado: "en_preparacion", texto: textos.acciones.preparar, principal: false },
          { estado: "listo", texto: textos.acciones.listo, principal: true },
        ]
      : item.estadoPreparacion === "en_preparacion"
        ? [{ estado: "listo", texto: textos.acciones.listo, principal: true }]
        : [];

  return (
    <li className={`flex flex-col gap-2 py-3 ${demorado ? "text-danger" : ""}`}>
      <div className={`break-words [overflow-wrap:anywhere] ${item.anulado ? "line-through" : ""}`}>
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
        <span className={`rounded-full px-3 py-1 ${INSIGNIA[item.estadoPreparacion] ?? "border-primary text-primary"}`}>
          {textos.estadosItem[item.estadoPreparacion]}
        </span>
        {item.libre?.rol === "porLaLibre" && <EtiquetaLibre texto={copy.libre.porLaLibre} />}
        {item.agregado && <span className="rounded-full border border-info px-3 py-1 text-info">{textos.agregado}</span>}
        {item.anulado && (
          <span className="text-danger">
            {textos.anulado}
            {item.motivoAnulacion ? `: ${item.motivoAnulacion}` : ""}
          </span>
        )}
        {demorado && <span className="font-bold">{textos.demorado}</span>}
      </div>
      {acciones.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {acciones.map((a) => (
            <button
              key={a.estado}
              type="button"
              className={`${a.principal ? botonPrincipal : botonSecundario} min-h-14 flex-1 text-lg`}
              disabled={accion.pendiente}
              onClick={() => accion.correr(() => ignorandoYaMovido(() => preparar({ itemId: item._id, estado: a.estado })), "")}
            >
              {a.texto}
            </button>
          ))}
        </div>
      )}
      <Avisos error={accion.error} hecho={null} />
    </li>
  );
}
