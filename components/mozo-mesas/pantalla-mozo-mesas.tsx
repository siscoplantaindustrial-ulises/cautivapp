"use client";

import Link from "next/link";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { BarCopy } from "@/bars";
import { TEXTOS_MOZO_MESAS as t } from "@/bars/la-cautiva/textos-mozo-mesas";
import { TEXTOS_SIN_CONEXION as tsc } from "@/bars/la-cautiva/textos-sin-conexion";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPeligro, botonPrincipal, botonSecundario, botonSeleccionado, campo, etiqueta, insignia, insigniaAcento, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { useAvisoConexion } from "@/components/conexion/use-aviso-conexion";
import { ComensalesRapidos } from "@/components/mozo-mesas/comensales-rapidos";
import { CampoReferencia, ReferenciaDeMesa } from "@/components/mozo-mesas/referencia-mesa";
import { ReservaDeMesa, SelectorReserva } from "@/components/mozo-mesas/reserva-mesa";
import { TEXTOS_CIERRE as tcierre } from "@/components/mozo-mesas/textos";
import { useConsulta, useConsultaViva } from "@/components/sin-conexion/use-consulta";
import { Vacio } from "@/components/vacio";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useAlmacenado } from "@/lib/cocina/almacen";
import { beep, crearContextoAudio } from "@/lib/cocina/sonido";
import { clavesLlamados, llamadosNuevos } from "@/lib/llamados/llamados";
import { TEXTOS_COBRO_MESA as tc } from "@/bars/la-cautiva/textos-cobro-mesa";
import { esLlamadoDePago, rutaDeCuenta, textoDeLlamado } from "@/lib/cobro-mesa/cobro-mesa";
import { agruparPorSector, esSaldoPendiente, filtrarMesas, FILTROS_MESAS, type FiltroMesas, hace, mesasConPedidos, tiempoAbierta } from "@/lib/mozo-mesas/mesas";
import { nuevaClave } from "@/lib/comandas/comanda";
import { aperturaDe, comandasDeSesion, esSesionLocal, nuevaApertura, quitar, sePuedeCorregir } from "@/lib/sin-conexion/cola";
import { conAperturas } from "@/lib/sin-conexion/mesas";
import { navegarSinRed } from "@/lib/sin-conexion/rutas";
import { actualizarCola, encolarYEsperar, useCola } from "@/lib/sin-conexion/store";

type Mesa = FunctionReturnType<typeof api.salon.mesas>[number];
type Sesion = NonNullable<Mesa["sesion"]>;

const CADA_30S = 30_000;
/** modo-offline: how long the opening waits for the answer; after that the table opens on this device. */
const ESPERA_APERTURA_MS = 4000;
/** Mismo interruptor de sonido que tenía la pantalla Llamados (se recuerda por dispositivo). */
const CLAVE_SONIDO = "llamados.sonido";

/** Hora actual; `null` hasta montar (leer el reloj en el render rompe el prerender). */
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

/**
 * llamar-mozo S8 (L6): sonido en Mis mesas cuando aparece un llamado activo nuevo. La primera
 * lectura es la línea de base; un "Voy" que cierra llamados no suena.
 */
function useSonidoLlamados(mesas: Mesa[] | undefined, t: BarCopy["llamados"]) {
  const [guardado, guardar] = useAlmacenado(CLAVE_SONIDO);
  const activo = guardado === "1";
  const audio = useRef<AudioContext | null>(null);
  const visto = useRef<Set<string> | null>(null);
  const [anuncio, setAnuncio] = useState("");

  useEffect(() => {
    if (mesas === undefined) {
      visto.current = null;
      return;
    }
    const actuales = clavesLlamados(mesas);
    const nuevos = llamadosNuevos(visto.current, actuales);
    visto.current = actuales;
    if (nuevos === 0) return;
    // Evento externo (datos en vivo): se anuncia en pantalla y, si está activo, suena.
    setAnuncio((a) => (a === t.nuevo ? `${t.nuevo} ` : t.nuevo));
    if (activo && audio.current) beep(audio.current);
  }, [mesas, activo, t.nuevo]);

  // Sonido recordado de una visita anterior: el navegador exige un gesto para audio.
  useEffect(() => {
    if (!activo) return;
    const habilitar = () => {
      audio.current ??= crearContextoAudio();
      void audio.current?.resume();
    };
    window.addEventListener("pointerdown", habilitar, { once: true });
    return () => window.removeEventListener("pointerdown", habilitar);
  }, [activo]);

  function alternar() {
    if (activo) {
      guardar("0");
      return;
    }
    audio.current ??= crearContextoAudio();
    if (audio.current) beep(audio.current);
    guardar("1");
  }
  return { activo, alternar, anuncio };
}

function mensajeDe(e: unknown): string {
  const data: unknown = (e as { data?: unknown } | null)?.data;
  const m = typeof data === "object" && data !== null ? (data as { message?: unknown }).message : undefined;
  return typeof m === "string" ? m : "";
}

/**
 * `/mozo`: mis mesas por sector, abrir/cerrar, pedidos de ingreso y dispositivos (mesas-y-sesiones T4/T10).
 * Arriba, una franja "Pedidos de ingreso" con Aceptar/Rechazar por mesa; en la grilla, las mesas con
 * pedidos se resaltan y van primero dentro de su sector.
 *
 * En computadora (`lg`) es un tablero: las mesas a la izquierda, con filtros, y una columna fija a la derecha con el detalle
 * de la mesa elegida y lo que hay para hacer. En el celular la mesa elegida ocupa la pantalla.
 */
export function PantallaMozoMesas({ copy, listos }: { copy: BarCopy; listos?: ReactNode }) {
  const delServidor = useConsulta(api.salon.mesas, {});
  const cola = useCola();
  // modo-offline: with the tables opened on this device that are still waiting for the connection.
  const mesas = useMemo(() => delServidor && conAperturas(delServidor, cola), [delServidor, cola]);
  const sinConexion = useAvisoConexion();
  const ahora = useAhora();
  const permisos = useAcceso()?.permisos ?? [];
  const atiende = permisos.includes("calls.attend");
  const sonido = useSonidoLlamados(mesas, copy.llamados);
  const [elegida, setElegida] = useState<Id<"tables"> | null>(null);

  const [filtro, setFiltro] = useState<FiltroMesas>("todas");

  const mesa = mesas?.find((m) => m._id === elegida) ?? null;
  const hayElegida = mesa !== null;
  useEffect(() => {
    if (!hayElegida) return;
    const alTeclear = (e: KeyboardEvent) => e.key === "Escape" && setElegida(null);
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [hayElegida]);

  const activas = mesas?.filter((m) => m.activa) ?? [];
  const conPedidos = mesasConPedidos(activas);
  const visibles = filtrarMesas(activas, filtro);
  /** Con una mesa elegida el celular muestra solo su detalle; la computadora sigue mostrando el tablero. */
  const soloSinElegida = hayElegida ? "max-lg:hidden" : "";
  return (
    <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-x-8 xl:grid-cols-[minmax(0,1fr)_27rem]">
      <div className={`flex flex-wrap items-center gap-3 empty:hidden lg:col-span-2 ${soloSinElegida}`}>
        {activas.length > 0 && (
          // On the phone the filters only show up if one was left on (a tablet turned from landscape to portrait).
          <div role="group" aria-label={t.tablero.filtros} className={`${filtro === "todas" ? "hidden lg:flex" : "flex"} flex-wrap gap-2`}>
            {FILTROS_MESAS.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filtro === f}
                onClick={() => setFiltro(f)}
                className={`${filtro === f ? botonSeleccionado : botonSecundario} min-h-11 rounded-full px-5`}
              >
                {t.tablero.filtro[f]}
                <span className="cifras text-sm font-normal">{filtrarMesas(activas, f).length}</span>
              </button>
            ))}
          </div>
        )}
        {atiende && (
          <button
            type="button"
            aria-pressed={sonido.activo}
            className={`${sonido.activo ? botonSecundario : botonPrincipal} rounded-full px-6 lg:ml-auto lg:min-h-11`}
            onClick={sonido.alternar}
          >
            {sonido.activo ? copy.llamados.sonido.silenciar : copy.llamados.sonido.activar}
          </button>
        )}
      </div>
      <p aria-live="polite" role="status" className="sr-only">
        {sonido.anuncio}
      </p>
      <aside className="flex flex-col gap-6 lg:sticky lg:top-4 lg:col-start-2 lg:row-start-2 lg:-m-1 lg:max-h-[calc(100dvh-2rem)] lg:gap-4 lg:overflow-y-auto lg:p-1 lg:[scrollbar-width:thin]">
        <fieldset disabled={sinConexion} className="contents">
          {listos}
        </fieldset>
        {conPedidos.length > 0 && (
          <section aria-label={t.pedidos.titulo} className={`flex flex-col gap-3 ${soloSinElegida}`}>
            <h2 className="cartel text-2xl">{t.pedidos.titulo}</h2>
            {conPedidos.map((m) => (
              <div key={m._id} className={`${tarjeta} flex flex-col gap-3 border-2 border-accent`}>
                <h3 className="cartel text-2xl">
                  {t.mesa(m.numero)}
                  {m.sesion?.referencia != null && <span className="ml-2 text-lg font-semibold text-accent">“{m.sesion.referencia}”</span>}
                </h3>
                {m.sesion && <ListaPedidos sessionId={m.sesion._id} copy={copy} ahora={ahora} />}
              </div>
            ))}
          </section>
        )}
        {mesa ? (
          <section
            aria-label={t.tablero.detalle}
            className="lg:order-first lg:rounded-2xl lg:border-2 lg:border-primary lg:p-5"
          >
            <DetalleMesa key={mesa._id} mesa={mesa} copy={copy} ahora={ahora} volver={() => setElegida(null)} />
          </section>
        ) : (
          activas.length > 0 && (
            <p className="hidden rounded-2xl border border-dashed border-rule p-5 text-text-muted lg:block">{t.tablero.elegi}</p>
          )
        )}
      </aside>
      <div className={`flex min-w-0 flex-col gap-6 lg:col-start-1 lg:row-start-2 ${soloSinElegida}`}>
        {mesas === undefined ? (
          <p role="status" className="text-text-muted">{t.cargando}</p>
        ) : activas.length === 0 ? (
          <Vacio {...t.sinMesas} />
        ) : visibles.length === 0 ? (
          <p role="status" className="text-text-muted">{t.tablero.sinResultados}</p>
        ) : (
          agruparPorSector(visibles, t.sinSector).map((g) => (
            <section key={g.nombre} aria-label={g.nombre} className="flex flex-col gap-3">
              <h2 className="cartel text-2xl">{g.nombre}</h2>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))]">
                {g.mesas.map((m) => (
                  <li key={m._id} className={`rounded-2xl ${m._id === elegida ? "lg:outline-3 lg:outline-offset-3 lg:outline-text" : ""}`}>
                    <TarjetaMesa mesa={m} elegida={m._id === elegida} copy={copy} ahora={ahora} atiende={atiende} alElegir={() => setElegida(m._id)} />
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  );
}

function TarjetaMesa({ mesa, elegida, copy, ahora, atiende, alElegir }: { mesa: Mesa; elegida: boolean; copy: BarCopy; ahora: number | null; atiende: boolean; alElegir: () => void }) {
  const s = mesa.sesion;
  const pedidos = s?.pendientes ?? 0;
  const listos = s?.listos ?? 0;
  const llamados = s?.llamadosMotivos ?? [];
  const puedeCargar = (useAcceso()?.permisos ?? []).includes("orders.create");
  const hrefPedido = `/mozo/mesa/${mesa._id}`;
  return (
    // One card per table, so the row keeps even heights. On a computer a free table is an outline (`.mesa-libre`) and the busy ones stand out.
    <div
      className={`papel flex h-full flex-col transition lg:hover:-translate-y-0.5 ${s ? "" : "mesa-libre"} ${pedidos > 0 ? "border-2 border-accent ring-4 ring-accent/40" : ""}`}
    >
      <button type="button" onClick={alElegir} aria-pressed={elegida} className="flex min-h-32 w-full min-w-0 flex-1 flex-col items-start gap-2 overflow-hidden rounded-2xl p-5 text-left lg:min-h-28 lg:p-4">
        {/* Title on one line, status badge under it: a narrow phone card has no room for both side by side. */}
        <span className="cartel text-2xl leading-tight whitespace-nowrap">{t.mesa(mesa.numero)}</span>
        {s?.referencia != null && <span className="w-full truncate font-semibold text-accent">“{s.referencia}”</span>}
        <span className={s ? insigniaAcento : `${insignia} lg:bg-transparent`}>{s ? t.ocupada : t.libre}</span>
        {s && (
          <span className="flex flex-col gap-1 text-sm text-text-muted">
            <span>{t.comensales(s.comensales)}</span>
            {ahora !== null && <span>{t.abiertaHace(tiempoAbierta(s.abiertaEn, ahora))}</span>}
            <span>{t.dispositivos(s.dispositivos)}</span>
          </span>
        )}
        {listos > 0 && <span className={`${insigniaAcento} ring-2 ring-accent/60`}>{t.listos(listos)}</span>}
        {pedidos > 0 && <span className={`${insigniaAcento} animate-pulse`}>{t.quiereEntrar(pedidos)}</span>}
      </button>
      {s && puedeCargar && (
        // The most repeated action of the shift, without going through the table's detail.
        <Link href={hrefPedido} onNavigate={(e) => navegarSinRed(hrefPedido, e)} aria-label={t.cargarPedidoDe(mesa.numero)} className={`${botonPrincipal} mx-3 mb-3 px-3 text-center`}>
          {t.cargarPedido}
        </Link>
      )}
      {s && llamados.length > 0 && (
        // S8 (L6): los motivos de la mesa que llama y un solo "Voy" debajo que los cierra todos.
        <div className="flex flex-col gap-2 border-t-2 border-accent p-5 pt-3 lg:p-4 lg:pt-3">
          <ul className="flex flex-col gap-1 text-sm font-semibold">
            {llamados.map((l, i) => (
              <li key={i}>{textoDeLlamado(l)}</li>
            ))}
          </ul>
          {atiende && <BotonVoy sessionId={s._id} copy={copy} />}
          {atiende && llamados.some(esLlamadoDePago) && (
            <Link href={rutaDeCuenta(mesa._id)} onNavigate={(e) => navegarSinRed(rutaDeCuenta(mesa._id), e)} className={`${botonSecundario} min-h-11 self-start px-6 text-base`}>
              {tc.cuentaAtajo}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

function BotonVoy({ sessionId, copy }: { sessionId: Id<"tableSessions">; copy: BarCopy }) {
  const voy = useMutation(api.llamados.voyMesa);
  const accion = useAccion(copy.erroresApi);
  return (
    <>
      <button type="button" className={`${botonPrincipal} min-h-11 self-start px-6 text-base`} disabled={accion.pendiente} onClick={() => accion.correr(() => voy({ sessionId }), copy.llamados.hecho)}>
        {copy.llamados.voy}
      </button>
      <Avisos error={accion.error} hecho={accion.hecho} />
    </>
  );
}

function ListaPedidos({ sessionId, copy, ahora }: { sessionId: Id<"tableSessions">; copy: BarCopy; ahora: number | null }) {
  const pedidos = useConsultaViva(api.mesas.solicitudes, { sessionId });
  const aceptar = useMutation(api.mesas.aceptar);
  const rechazar = useMutation(api.mesas.rechazar);
  const accion = useAccion(copy.erroresApi);
  if (pedidos === undefined) return <p role="status" className="text-text-muted">{t.cargando}</p>;
  return (
    <div className="flex flex-col gap-3">
      {pedidos.length === 0 && <p className="text-text-muted">{t.pedidos.sinPedidos}</p>}
      <ul className="flex flex-col gap-3">
        {pedidos.map((p) => (
          <li key={p._id} className="flex flex-col gap-2">
            {ahora !== null && <span className="font-semibold">{t.pedidos.pidioHace(hace(p.solicitadoEn, ahora))}</span>}
            <span className="grid grid-cols-2 gap-3">
              <button type="button" className={`${botonPrincipal} min-h-14 text-lg`} disabled={accion.pendiente} onClick={() => accion.correr(() => aceptar({ accesoId: p._id }), t.hechos.aceptado)}>
                {t.pedidos.aceptar}
              </button>
              <button type="button" className={`${botonPeligro} min-h-14 text-lg`} disabled={accion.pendiente} onClick={() => accion.correr(() => rechazar({ accesoId: p._id }), t.hechos.rechazado)}>
                {t.pedidos.rechazar}
              </button>
            </span>
          </li>
        ))}
      </ul>
      <Avisos error={accion.error} hecho={accion.hecho} />
    </div>
  );
}

function DetalleMesa({ mesa, copy, ahora, volver }: { mesa: Mesa; copy: BarCopy; ahora: number | null; volver: () => void }) {
  const permisos = useAcceso()?.permisos ?? [];
  const s = mesa.sesion;
  const [abierta, setAbierta] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-5 lg:flex-row-reverse lg:items-center lg:justify-between">
        <button type="button" className={`${botonSecundario} self-start lg:min-h-11 lg:px-4`} onClick={volver}>
          <span className="lg:hidden">← {t.volver}</span>
          <span className="hidden lg:inline">{t.tablero.cerrarDetalle}</span>
        </button>
        <h2 className="cartel text-4xl lg:text-3xl">{t.mesa(mesa.numero)}</h2>
      </div>
      {s && esSesionLocal(s._id) ? (
        <MesaLocal mesaId={mesa._id} sesion={s} confirmacion={abierta} />
      ) : s ? (
        <MesaOcupada key={s._id} mesaId={mesa._id} sesion={s} puedeAbrir={permisos.includes("tables.open")} confirmacion={abierta} copy={copy} ahora={ahora} puedeCerrar={permisos.includes("tables.close")} alCerrar={volver} />
      ) : (
        <AbrirMesa mesaId={mesa._id} numero={mesa.numero} copy={copy} alAbrir={setAbierta} />
      )}
    </div>
  );
}

function AbrirMesa({ mesaId, numero, copy, alAbrir }: { mesaId: Id<"tables">; numero: number; copy: BarCopy; alAbrir: (aviso: string) => void }) {
  const sinConexion = useAvisoConexion();
  const puedeCargar = (useAcceso()?.permisos ?? []).includes("orders.create");
  const [pendiente, setPendiente] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [reservaId, setReservaId] = useState("");
  const [referencia, setReferencia] = useState("");
  // With a real keyboard the waiter types the number right after picking the table; on a phone it would pop the keyboard up.
  const cantidad = useRef<HTMLInputElement>(null);
  const enPantalla = useRef(true);
  useEffect(() => {
    enPantalla.current = true;
    return () => {
      enPantalla.current = false;
    };
  }, []);
  useEffect(() => {
    if (window.matchMedia("(min-width: 64rem)").matches) cantidad.current?.focus();
  }, []);
  const n = Number(texto);
  const valido = texto !== "" && Number.isInteger(n) && n >= 1 && n <= 50;

  async function abrirPara(comensales: number) {
    if (pendiente) return;
    setPendiente(true);
    setError(null);
    const clave = nuevaClave();
    const respuesta = encolarYEsperar(
      nuevaApertura({ clave, mesaId, numero, creadoEn: Date.now(), comensales, referencia: referencia.trim(), reservaId: reservaId === "" || sinConexion ? null : reservaId }),
      sinConexion ? 0 : ESPERA_APERTURA_MS,
    );
    if (puedeCargar) {
      // Whoever opens a table loads its order next. It is already queued, so it takes comandas now; a rejection shows there.
      navegarSinRed(`/mozo/mesa/${mesaId}`, { preventDefault: () => undefined });
      return;
    }
    const r = await respuesta;
    setPendiente(false);
    if (r.tipo === "rechazada") {
      // Off this screen, the rejection stays in "hay que revisar".
      if (!enPantalla.current) return;
      actualizarCola((c) => quitar(c, clave));
      setError(r.error);
      return;
    }
    alAbrir(r.tipo === "confirmada" ? t.hechos.abierta(numero) : tsc.mesa.abierta(numero));
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (valido) void abrirPara(n);
  }

  return (
    <form onSubmit={enviar} className={`${tarjeta} flex flex-col gap-4`}>
      {!sinConexion && <SelectorReserva copy={copy} valor={reservaId} alElegir={setReservaId} />}
      <ComensalesRapidos deshabilitado={pendiente} alElegir={(c) => void abrirPara(c)} />
      <CampoReferencia valor={referencia} alCambiar={setReferencia} />
      <label className={etiqueta}>
        {t.abrir.comensales}
        <input ref={cantidad} className={campo} type="number" inputMode="numeric" min={1} max={50} value={texto} onChange={(e) => setTexto(e.target.value)} />
        <span className="font-normal">{t.abrir.ayuda}</span>
      </label>
      {texto !== "" && !valido && <p role="alert" className="font-semibold text-danger">{t.abrir.invalido}</p>}
      <Avisos error={error} hecho={null} />
      <button type="submit" className={botonSecundario} disabled={!valido || pendiente}>
        {t.abrir.confirmar}
      </button>
    </form>
  );
}

function EnlacePedidos({ mesaId }: { mesaId: string }) {
  const href = `/mozo/mesa/${mesaId}`;
  return (
    <Link href={href} onNavigate={(e) => navegarSinRed(href, e)} className={`${botonPrincipal} min-h-14 text-lg`}>
      {t.pedidosDeLaMesa}
    </Link>
  );
}

/** modo-offline: opened on this device and still unknown to the server: it takes comandas, and nothing that needs a real session. */
function MesaLocal({ mesaId, sesion, confirmacion }: { mesaId: string; sesion: Sesion; confirmacion: string | null }) {
  const cola = useCola();
  const apertura = aperturaDe(cola, mesaId);
  const cancelable = apertura !== null && sePuedeCorregir(apertura) && !cola.some((p) => p.tipo === "comanda" && p.sessionId === sesion._id);
  return (
    <div className="flex flex-col gap-5">
      <EnlacePedidos mesaId={mesaId} />
      <p className="text-text-muted">{t.comensales(sesion.comensales)}</p>
      {sesion.referencia !== null && <p className="text-lg font-semibold text-accent">“{sesion.referencia}”</p>}
      <p role="status" className="font-semibold">{confirmacion ?? tsc.mesa.local}</p>
      {cancelable && (
        <button type="button" className={`${botonSecundario} self-start`} onClick={() => actualizarCola((c) => quitar(c, apertura.clave))}>
          {tsc.mesa.cancelar}
        </button>
      )}
    </div>
  );
}

function MesaOcupada({ mesaId, sesion, puedeAbrir, confirmacion, copy, ahora, puedeCerrar, alCerrar }: { mesaId: Id<"tables">; sesion: Sesion; puedeAbrir: boolean; confirmacion: string | null; copy: BarCopy; ahora: number | null; puedeCerrar: boolean; alCerrar: () => void }) {
  const sessionId = sesion._id;
  const cola = useCola();
  const sinConexion = useAvisoConexion();
  const dispositivos = useConsultaViva(api.mesas.dispositivos, { sessionId });
  const revocar = useMutation(api.mesas.revocar);
  const cerrar = useMutation(api.mesas.cerrar);
  const accion = useAccion(copy.erroresApi);
  const [pidiendoMotivo, setPidiendoMotivo] = useState(false);
  const [confirmandoCierre, setConfirmandoCierre] = useState(false);
  const [motivo, setMotivo] = useState("");
  // U3 / S7: closing voids what the kitchen has not prepared yet; the waiter is told how many.
  const vista = useConsulta(api.comandas.mesa, { mesaId });
  const sinPreparar = (vista?.items ?? []).filter((i) => !i.anulado && (i.estado === "pendiente" || i.estado === "en_preparacion")).length;

  async function hacerCerrar(conMotivo: string | undefined) {
    await accion.correr(async () => {
      try {
        await cerrar({ sessionId, ...(conMotivo ? { motivo: conMotivo } : {}) });
      } catch (e) {
        // R10: el servidor pide el motivo; se pregunta y se reintenta.
        if (!conMotivo && esSaldoPendiente(mensajeDe(e))) {
          setPidiendoMotivo(true);
          return;
        }
        throw e;
      }
      alCerrar();
    }, "");
  }

  return (
    <div className="flex flex-col gap-5">
      <EnlacePedidos mesaId={mesaId} />
      <p className="text-text-muted">
        {t.comensales(sesion.comensales)}
        {ahora !== null && ` · ${t.abiertaHace(tiempoAbierta(sesion.abiertaEn, ahora))}`}
      </p>
      {confirmacion && <p role="status" className="font-semibold text-success">{confirmacion}</p>}
      {sinConexion && <p role="status" className="text-text-muted">{tsc.necesitaRed}</p>}
      <fieldset disabled={sinConexion} className="contents">
      <ReferenciaDeMesa mesaId={mesaId} referencia={sesion.referencia} puedeCambiar={puedeAbrir} copy={copy} />
      <ReservaDeMesa sessionId={sessionId} reserva={sesion.reserva} copy={copy} />

      <section aria-label={t.pedidos.titulo} className={`${tarjeta} flex flex-col gap-3 ${sesion.pendientes > 0 ? "border-2 border-accent" : ""}`}>
        <h3 className="font-semibold">{t.pedidos.titulo}</h3>
        <ListaPedidos sessionId={sessionId} copy={copy} ahora={ahora} />
      </section>

      <section className={`${tarjeta} flex flex-col gap-3`}>
        <h3 className="font-semibold">{t.dispositivosTitulo}</h3>
        {dispositivos === undefined ? (
          <p role="status" className="text-text-muted">{t.cargando}</p>
        ) : dispositivos.length === 0 ? (
          <p className="text-text-muted">{t.sinDispositivos}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {dispositivos.map((d) => (
              <li key={d._id} className="flex items-center justify-between gap-3">
                <span className="flex flex-col gap-1">
                  <span className={d.estado === "activo" ? insigniaAcento : insignia}>{t.estadosAcceso[d.estado]}</span>
                  {ahora !== null && <span className="text-sm text-text-muted">{t.desdeHace(tiempoAbierta(d.creadoEn, ahora))}</span>}
                </span>
                {d.estado === "activo" && (
                  <button type="button" className={botonPeligro} disabled={accion.pendiente} onClick={() => accion.correr(() => revocar({ accesoId: d._id }), t.hechos.revocado)}>
                    {t.revocar}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Avisos error={accion.error} hecho={accion.hecho} />

      {/* A comanda still on its way would be left without a table. */}
      {puedeCerrar && comandasDeSesion(cola, sessionId).length === 0 &&
        (pidiendoMotivo ? (
          <form
            className={`${tarjeta} flex flex-col gap-3`}
            onSubmit={(e) => {
              e.preventDefault();
              if (motivo.trim() !== "") void hacerCerrar(motivo.trim());
            }}
          >
            <label className={etiqueta}>
              {t.cerrar.motivo}
              <input className={campo} value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)} />
              <span className="font-normal">{t.cerrar.motivoAyuda}</span>
            </label>
            <div className="flex gap-3">
              <button type="submit" className={botonPeligro} disabled={motivo.trim() === "" || accion.pendiente}>
                {t.cerrar.confirmar}
              </button>
              <button type="button" className={botonSecundario} onClick={() => setPidiendoMotivo(false)}>
                {t.cerrar.cancelar}
              </button>
            </div>
          </form>
        ) : confirmandoCierre ? (
          <div role="group" aria-label={tcierre.pregunta} className={`${tarjeta} flex flex-col gap-3`}>
            <p className="font-semibold">{tcierre.pregunta}</p>
            <p className="text-text-muted">{sinPreparar > 0 ? tcierre.anulan(sinPreparar) : tcierre.sinPendientes}</p>
            <div className="flex gap-3">
              <button
                type="button"
                className={botonPeligro}
                disabled={accion.pendiente}
                onClick={async () => {
                  setConfirmandoCierre(false);
                  await hacerCerrar(undefined);
                }}
              >
                {tcierre.confirmar}
              </button>
              <button type="button" className={botonSecundario} onClick={() => setConfirmandoCierre(false)}>
                {tcierre.cancelar}
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className={botonPeligro} disabled={accion.pendiente} onClick={() => setConfirmandoCierre(true)}>
            {t.cerrar.boton}
          </button>
        ))}
      </fieldset>
    </div>
  );
}
