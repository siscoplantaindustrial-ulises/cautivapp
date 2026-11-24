"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useState } from "react";
import type { BarCopy } from "@/bars";
import { TEXTOS_MOZO_MESAS as t } from "@/bars/la-cautiva/textos-mozo-mesas";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta, insignia, insigniaAcento, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { Vacio } from "@/components/vacio";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useAlmacenado } from "@/lib/cocina/almacen";
import { borrarCodigo, claveCodigo, guardarCodigo } from "@/lib/mozo-mesas/codigo";
import { agruparPorSector, esSaldoPendiente, estaBloqueada, tiempoAbierta } from "@/lib/mozo-mesas/mesas";

type Mesa = FunctionReturnType<typeof api.salon.mesas>[number];
type Sesion = NonNullable<Mesa["sesion"]>;

const CADA_30S = 30_000;
const formatoHora = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit" });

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

function almacen(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function mensajeDe(e: unknown): string {
  const data: unknown = (e as { data?: unknown } | null)?.data;
  const m = typeof data === "object" && data !== null ? (data as { message?: unknown }).message : undefined;
  return typeof m === "string" ? m : "";
}

/** `/mozo`: mis mesas por sector, abrir/cerrar, código y dispositivos (mesas-y-sesiones T4). */
export function PantallaMozoMesas({ copy }: { copy: BarCopy }) {
  const mesas = useQuery(api.salon.mesas, {});
  const ahora = useAhora();
  const [elegida, setElegida] = useState<Id<"tables"> | null>(null);

  // Códigos de sesiones que ya no están abiertas: se olvidan.
  useEffect(() => {
    if (mesas === undefined) return;
    const st = almacen();
    if (!st) return;
    const prefijo = claveCodigo("");
    const abiertas = new Set(mesas.flatMap((m) => (m.sesion ? [claveCodigo(m.sesion._id)] : [])));
    for (let i = st.length - 1; i >= 0; i--) {
      const clave = st.key(i);
      if (clave?.startsWith(prefijo) && !abiertas.has(clave)) st.removeItem(clave);
    }
  }, [mesas]);

  const mesa = mesas?.find((m) => m._id === elegida) ?? null;
  if (mesa) return <DetalleMesa mesa={mesa} copy={copy} ahora={ahora} volver={() => setElegida(null)} />;

  const activas = mesas?.filter((m) => m.activa) ?? [];
  return (
    <div className="flex flex-col gap-6">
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
                  <TarjetaMesa mesa={m} ahora={ahora} alElegir={() => setElegida(m._id)} />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

function Bloqueo({ sesion, ahora }: { sesion: Sesion; ahora: number | null }) {
  if (ahora === null || sesion.bloqueadaHasta === null || !estaBloqueada(sesion.bloqueadaHasta, ahora)) return null;
  return (
    <span role="alert" className="block rounded-xl border border-danger bg-danger/10 p-2 text-sm font-semibold text-danger">
      {t.bloqueada}. {t.bloqueadaHasta(formatoHora.format(sesion.bloqueadaHasta))}
    </span>
  );
}

function TarjetaMesa({ mesa, ahora, alElegir }: { mesa: Mesa; ahora: number | null; alElegir: () => void }) {
  const s = mesa.sesion;
  return (
    <button type="button" onClick={alElegir} className={`${tarjeta} flex min-h-32 w-full flex-col items-start gap-2 text-left`}>
      <span className="flex w-full items-center justify-between gap-2">
        <span className="cartel text-3xl">{t.mesa(mesa.numero)}</span>
        <span className={s ? insigniaAcento : insignia}>{s ? t.ocupada : t.libre}</span>
      </span>
      {s && (
        <span className="flex flex-col gap-1 text-sm text-text-muted">
          <span>{t.comensales(s.comensales)}</span>
          {ahora !== null && <span>{t.abiertaHace(tiempoAbierta(s.abiertaEn, ahora))}</span>}
          <span>{t.dispositivos(s.dispositivos)}</span>
          <Bloqueo sesion={s} ahora={ahora} />
        </span>
      )}
    </button>
  );
}

function CodigoGrande({ codigo }: { codigo: string }) {
  return (
    <p aria-label={`${t.codigo.titulo}: ${codigo.split("").join(" ")}`} className="cartel text-center text-6xl tracking-[0.3em] tabular-nums">
      {codigo}
    </p>
  );
}

function DetalleMesa({ mesa, copy, ahora, volver }: { mesa: Mesa; copy: BarCopy; ahora: number | null; volver: () => void }) {
  const permisos = useAcceso()?.permisos ?? [];
  const s = mesa.sesion;
  return (
    <div className="flex flex-col gap-5">
      <button type="button" className={`${botonSecundario} self-start`} onClick={volver}>
        ← {t.volver}
      </button>
      <h2 className="cartel text-4xl">{t.mesa(mesa.numero)}</h2>
      {s ? (
        <MesaOcupada sesion={s} copy={copy} ahora={ahora} puedeCerrar={permisos.includes("tables.close")} alCerrar={volver} />
      ) : (
        <AbrirMesa mesaId={mesa._id} copy={copy} />
      )}
    </div>
  );
}

function AbrirMesa({ mesaId, copy }: { mesaId: Id<"tables">; copy: BarCopy }) {
  const abrir = useMutation(api.mesas.abrir);
  const accion = useAccion(copy.erroresApi);
  const [texto, setTexto] = useState("");
  const n = Number(texto);
  const valido = texto !== "" && Number.isInteger(n) && n >= 1 && n <= 50;

  // Al abrir, la consulta en vivo pasa la mesa a "ocupada" y se muestra `MesaOcupada`,
  // que lee el código recién guardado.
  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!valido) return;
    await accion.correr(async () => {
      const r = await abrir({ mesaId, comensales: n });
      guardarCodigo(almacen(), r.sessionId, r.codigo);
    }, t.hechos.abierta);
  }

  return (
    <form onSubmit={enviar} className={`${tarjeta} flex flex-col gap-3`}>
      <label className={etiqueta}>
        {t.abrir.comensales}
        <input className={campo} type="number" inputMode="numeric" min={1} max={50} value={texto} onChange={(e) => setTexto(e.target.value)} />
        <span className="font-normal">{t.abrir.ayuda}</span>
      </label>
      {texto !== "" && !valido && <p role="alert" className="font-semibold text-danger">{t.abrir.invalido}</p>}
      <Avisos error={accion.error} hecho={null} />
      <button type="submit" className={botonPrincipal} disabled={!valido || accion.pendiente}>
        {t.abrir.confirmar}
      </button>
    </form>
  );
}

function MesaOcupada({ sesion, copy, ahora, puedeCerrar, alCerrar }: { sesion: Sesion; copy: BarCopy; ahora: number | null; puedeCerrar: boolean; alCerrar: () => void }) {
  const sessionId = sesion._id;
  const [guardado, avisar] = useAlmacenado(claveCodigo(sessionId));
  const codigo = guardado !== null && /^\d{6}$/.test(guardado) ? guardado : null;
  const dispositivos = useQuery(api.mesas.dispositivos, { sessionId });
  const regenerar = useMutation(api.mesas.regenerarCodigo);
  const revocar = useMutation(api.mesas.revocar);
  const cerrar = useMutation(api.mesas.cerrar);
  const accion = useAccion(copy.erroresApi);
  const [pidiendoMotivo, setPidiendoMotivo] = useState(false);
  const [motivo, setMotivo] = useState("");

  async function hacerRegenerar() {
    await accion.correr(async () => {
      const r = await regenerar({ sessionId });
      guardarCodigo(almacen(), sessionId, r.codigo);
      avisar(r.codigo);
    }, t.hechos.regenerado);
  }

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
      avisar("");
      borrarCodigo(almacen(), sessionId);
      alCerrar();
    }, "");
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-text-muted">
        {t.comensales(sesion.comensales)}
        {ahora !== null && ` · ${t.abiertaHace(tiempoAbierta(sesion.abiertaEn, ahora))}`}
      </p>
      <Bloqueo sesion={sesion} ahora={ahora} />

      <section className={`${tarjeta} flex flex-col gap-3`}>
        <h3 className="font-semibold">{t.codigo.titulo}</h3>
        {codigo ? (
          <>
            <CodigoGrande codigo={codigo} />
            <p className="text-sm text-text-muted">{t.codigo.ayuda}</p>
          </>
        ) : (
          <p className="text-center text-lg font-semibold">{t.codigo.sinGuardar}</p>
        )}
        <button type="button" className={botonSecundario} disabled={accion.pendiente} onClick={hacerRegenerar}>
          {t.regenerar.boton}
        </button>
        <p className="text-sm text-text-muted">{t.regenerar.explicacion}</p>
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
                  {ahora !== null && <span className="text-sm text-text-muted">{t.unidoHace(tiempoAbierta(d.creadoEn, ahora))}</span>}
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
              <input className={campo} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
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
        ) : (
          <button type="button" className={botonPeligro} disabled={accion.pendiente} onClick={() => hacerCerrar(undefined)}>
            {t.cerrar.boton}
          </button>
        ))}
    </div>
  );
}
