"use client";

import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useRef, useState } from "react";
import type { BarCopy } from "@/bars";
import { TEXTOS_MOZO_MESAS as t } from "@/bars/la-cautiva/textos-mozo-mesas";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta, insignia, insigniaAcento, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { ReservaDeMesa, SelectorReserva } from "@/components/mozo-mesas/reserva-mesa";
import { TEXTOS_CIERRE as tcierre } from "@/components/mozo-mesas/textos";
import { Vacio } from "@/components/vacio";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useAlmacenado } from "@/lib/cocina/almacen";
import { beep, crearContextoAudio } from "@/lib/cocina/sonido";
import { clavesLlamados, llamadosNuevos } from "@/lib/llamados/llamados";
import { TEXTOS_COBRO_MESA as tc } from "@/bars/la-cautiva/textos-cobro-mesa";
import { esLlamadoDePago, rutaDeCuenta, textoDeLlamado } from "@/lib/cobro-mesa/cobro-mesa";
import { agruparPorSector, esSaldoPendiente, hace, mesasConPedidos, tiempoAbierta } from "@/lib/mozo-mesas/mesas";

type Mesa = FunctionReturnType<typeof api.salon.mesas>[number];
type Sesion = NonNullable<Mesa["sesion"]>;

const CADA_30S = 30_000;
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
 */
export function PantallaMozoMesas({ copy }: { copy: BarCopy }) {
  const mesas = useQuery(api.salon.mesas, {});
  const ahora = useAhora();
  const permisos = useAcceso()?.permisos ?? [];
  const atiende = permisos.includes("calls.attend");
  const sonido = useSonidoLlamados(mesas, copy.llamados);
  const [elegida, setElegida] = useState<Id<"tables"> | null>(null);

  const mesa = mesas?.find((m) => m._id === elegida) ?? null;
  if (mesa) return <DetalleMesa mesa={mesa} copy={copy} ahora={ahora} volver={() => setElegida(null)} />;

  const activas = mesas?.filter((m) => m.activa) ?? [];
  const conPedidos = mesasConPedidos(activas);
  return (
    <div className="flex flex-col gap-6">
      {atiende && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            aria-pressed={sonido.activo}
            className={`${sonido.activo ? botonSecundario : botonPrincipal} rounded-full px-6`}
            onClick={sonido.alternar}
          >
            {sonido.activo ? copy.llamados.sonido.silenciar : copy.llamados.sonido.activar}
          </button>
        </div>
      )}
      <p aria-live="polite" role="status" className="sr-only">
        {sonido.anuncio}
      </p>
      {conPedidos.length > 0 && (
        <section aria-label={t.pedidos.titulo} className="flex flex-col gap-3">
          <h2 className="cartel text-2xl">{t.pedidos.titulo}</h2>
          {conPedidos.map((m) => (
            <div key={m._id} className={`${tarjeta} flex flex-col gap-3 border-2 border-accent`}>
              <h3 className="cartel text-2xl">{t.mesa(m.numero)}</h3>
              {m.sesion && <ListaPedidos sessionId={m.sesion._id} copy={copy} ahora={ahora} />}
            </div>
          ))}
        </section>
      )}
      {mesas === undefined ? (
        <p role="status" className="text-text-muted">{t.cargando}</p>
      ) : activas.length === 0 ? (
        <Vacio {...t.sinMesas} />
      ) : (
        agruparPorSector(activas, t.sinSector).map((g) => (
          <section key={g.nombre} aria-label={g.nombre} className="flex flex-col gap-3">
            <h2 className="cartel text-2xl">{g.nombre}</h2>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {g.mesas.map((m) => (
                <li key={m._id}>
                  <TarjetaMesa mesa={m} copy={copy} ahora={ahora} atiende={atiende} alElegir={() => setElegida(m._id)} />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

function TarjetaMesa({ mesa, copy, ahora, atiende, alElegir }: { mesa: Mesa; copy: BarCopy; ahora: number | null; atiende: boolean; alElegir: () => void }) {
  const s = mesa.sesion;
  const pedidos = s?.pendientes ?? 0;
  const listos = s?.listos ?? 0;
  const llamados = s?.llamadosMotivos ?? [];
  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={alElegir} className={`${tarjeta} flex min-h-32 w-full min-w-0 flex-col items-start gap-2 overflow-hidden text-left ${pedidos > 0 ? "border-2 border-accent ring-4 ring-accent/40" : ""}`}>
        {/* Title on one line, status badge under it: a narrow phone card has no room for both side by side. */}
        <span className="cartel text-2xl leading-tight whitespace-nowrap">{t.mesa(mesa.numero)}</span>
        <span className={s ? insigniaAcento : insignia}>{s ? t.ocupada : t.libre}</span>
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
      {s && llamados.length > 0 && (
        // S8 (L6): los motivos de la mesa que llama y un solo "Voy" debajo que los cierra todos.
        <div className={`${tarjeta} flex flex-col gap-2 border-2 border-accent`}>
          <ul className="flex flex-col gap-1 text-sm font-semibold">
            {llamados.map((l, i) => (
              <li key={i}>{textoDeLlamado(l)}</li>
            ))}
          </ul>
          {atiende && <BotonVoy sessionId={s._id} copy={copy} />}
          {atiende && llamados.some(esLlamadoDePago) && (
            <Link href={rutaDeCuenta(mesa._id)} className={`${botonSecundario} min-h-11 self-start px-6 text-base`}>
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
  const pedidos = useQuery(api.mesas.solicitudes, { sessionId });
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
      <button type="button" className={`${botonSecundario} self-start`} onClick={volver}>
        ← {t.volver}
      </button>
      <h2 className="cartel text-4xl">{t.mesa(mesa.numero)}</h2>
      {s ? (
        <MesaOcupada mesaId={mesa._id} sesion={s} confirmacion={abierta} copy={copy} ahora={ahora} puedeCerrar={permisos.includes("tables.close")} alCerrar={volver} />
      ) : (
        <AbrirMesa mesaId={mesa._id} numero={mesa.numero} copy={copy} alAbrir={setAbierta} />
      )}
    </div>
  );
}

function AbrirMesa({ mesaId, numero, copy, alAbrir }: { mesaId: Id<"tables">; numero: number; copy: BarCopy; alAbrir: (aviso: string) => void }) {
  const abrir = useMutation(api.mesas.abrir);
  const accion = useAccion(copy.erroresApi);
  const [texto, setTexto] = useState("");
  const [reservaId, setReservaId] = useState("");
  const n = Number(texto);
  const valido = texto !== "" && Number.isInteger(n) && n >= 1 && n <= 50;

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!valido) return;
    await accion.correr(async () => {
      await abrir({ mesaId, comensales: n, ...(reservaId !== "" ? { reservaId: reservaId as Id<"reservations"> } : {}) });
      alAbrir(t.hechos.abierta(numero));
    }, "");
  }

  return (
    <form onSubmit={enviar} className={`${tarjeta} flex flex-col gap-3`}>
      <label className={etiqueta}>
        {t.abrir.comensales}
        <input className={campo} type="number" inputMode="numeric" min={1} max={50} value={texto} onChange={(e) => setTexto(e.target.value)} />
        <span className="font-normal">{t.abrir.ayuda}</span>
      </label>
      <SelectorReserva copy={copy} valor={reservaId} alElegir={setReservaId} />
      {texto !== "" && !valido && <p role="alert" className="font-semibold text-danger">{t.abrir.invalido}</p>}
      <Avisos error={accion.error} hecho={null} />
      <button type="submit" className={botonPrincipal} disabled={!valido || accion.pendiente}>
        {t.abrir.confirmar}
      </button>
    </form>
  );
}

function MesaOcupada({ mesaId, sesion, confirmacion, copy, ahora, puedeCerrar, alCerrar }: { mesaId: Id<"tables">; sesion: Sesion; confirmacion: string | null; copy: BarCopy; ahora: number | null; puedeCerrar: boolean; alCerrar: () => void }) {
  const sessionId = sesion._id;
  const dispositivos = useQuery(api.mesas.dispositivos, { sessionId });
  const revocar = useMutation(api.mesas.revocar);
  const cerrar = useMutation(api.mesas.cerrar);
  const accion = useAccion(copy.erroresApi);
  const [pidiendoMotivo, setPidiendoMotivo] = useState(false);
  const [confirmandoCierre, setConfirmandoCierre] = useState(false);
  const [motivo, setMotivo] = useState("");
  // U3 / S7: closing voids what the kitchen has not prepared yet; the waiter is told how many.
  const vista = useQuery(api.comandas.mesa, { mesaId });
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
      <Link href={`/mozo/mesa/${mesaId}`} className={`${botonPrincipal} min-h-14 text-lg`}>
        {t.pedidosDeLaMesa}
      </Link>
      <p className="text-text-muted">
        {t.comensales(sesion.comensales)}
        {ahora !== null && ` · ${t.abiertaHace(tiempoAbierta(sesion.abiertaEn, ahora))}`}
      </p>
      {confirmacion && <p role="status" className="font-semibold text-success">{confirmacion}</p>}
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

      {puedeCerrar &&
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
    </div>
  );
}
