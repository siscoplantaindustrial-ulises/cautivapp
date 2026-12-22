"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState, type FormEvent } from "react";
import type { BarCopy, MensajesApi } from "@/bars";
import { SinAcceso } from "@/components/acceso/sin-acceso";
import { textosPanelDescuentos as t } from "@/bars/la-cautiva/textos-panel-descuentos";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import { formatearHora } from "@/lib/listos/hora";
import { formatearPesos } from "@/lib/carta/dinero";
import { etiquetaObjetivo, etiquetaValor, puedeAprobar } from "@/lib/descuentos-panel/filas";
import { convertirLimites, filasDeLimites, type FilaLimite } from "@/lib/descuentos-panel/limites";

/** `/panel/descuentos`: aprobaciones (`discounts.approve`) y límites por rol (`settings.manage`). */
export function PantallaDescuentos({
  zonaHoraria,
  mensajes,
  sinAcceso,
}: {
  zonaHoraria: string;
  mensajes: MensajesApi;
  sinAcceso: BarCopy["acceso"]["sinAcceso"];
}) {
  const permisos = useAcceso()?.permisos ?? [];
  if (!permisos.includes("discounts.approve") && !permisos.includes("settings.manage")) {
    return <SinAcceso titulo={sinAcceso.titulo} texto={sinAcceso.texto} enlace={{ href: "/", label: sinAcceso.volver }} />;
  }
  return (
    <div className="flex max-w-3xl flex-col gap-8 p-4 sm:p-6 xl:grid xl:max-w-none xl:grid-cols-2 xl:items-start xl:gap-x-12">
      <h1 className="cartel text-4xl xl:col-span-2">{t.titulo}</h1>
      {permisos.includes("discounts.approve") && <Pendientes zonaHoraria={zonaHoraria} mensajes={mensajes} />}
      {permisos.includes("settings.manage") && <Limites mensajes={mensajes} />}
    </div>
  );
}

type Pendiente = FunctionReturnType<typeof api.descuentos.pendientes>[number];

function Pendientes({ zonaHoraria, mensajes }: { zonaHoraria: string; mensajes: MensajesApi }) {
  const lista = useQuery(api.descuentos.pendientes, {});
  return (
    <section aria-labelledby="para-aprobar" className="flex flex-col gap-4">
      <h2 id="para-aprobar" className="text-2xl font-bold">
        {t.aprobar.titulo}
      </h2>
      <p className="text-sm text-text-muted">{t.aprobar.intro}</p>
      {lista === undefined ? (
        <p role="status" className="text-text-muted">
          {t.cargando}
        </p>
      ) : lista.length === 0 ? (
        <p role="status" className="text-text-muted">
          {t.aprobar.vacio}
        </p>
      ) : (
        <ul className="flex flex-col gap-4">
          {lista.map((d) => (
            <FilaPendiente key={d._id} d={d} zonaHoraria={zonaHoraria} mensajes={mensajes} />
          ))}
        </ul>
      )}
    </section>
  );
}

function FilaPendiente({ d, zonaHoraria, mensajes }: { d: Pendiente; zonaHoraria: string; mensajes: MensajesApi }) {
  const aprobar = useMutation(api.descuentos.aprobar);
  const rechazar = useMutation(api.descuentos.rechazar);
  const accion = useAccion(mensajes);
  const [rechazando, setRechazando] = useState(false);
  const [motivo, setMotivo] = useState("");
  return (
    <li className={`${tarjeta} flex min-w-0 flex-col gap-3`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="cartel min-w-0 text-xl [overflow-wrap:anywhere]">
          {d.mesaNumero === null ? t.aprobar.mesa : `${t.aprobar.mesa} ${d.mesaNumero}`} · {etiquetaObjetivo(d.alcance, d.itemNombre)}
        </p>
        <p className="font-sans text-xl font-bold tabular-nums">
          {etiquetaValor(d.tipo, d.valor)}
          {d.aprobable && d.tipo === "porcentaje" ? ` · ${formatearPesos(d.monto)}` : ""}
        </p>
      </div>
      <dl className="grid gap-1 text-sm break-words text-text-muted">
        <div>
          <dt className="inline font-semibold">{t.aprobar.motivo}: </dt>
          <dd className="inline">{d.motivo}</dd>
        </div>
        <div>
          <dt className="inline font-semibold">{t.aprobar.cargo}: </dt>
          <dd className="inline">{d.aplicadoPor?.nombre ?? "—"}</dd>
          {" · "}
          <dt className="inline font-semibold">{t.aprobar.autorizo}: </dt>
          <dd className="inline">{d.autorizadoPor?.nombre ?? "—"}</dd>
          {" · "}
          <dd className="inline">{formatearHora(d.creadoEn, zonaHoraria)}</dd>
        </div>
      </dl>
      {!puedeAprobar(d) && (
        <p role="alert" className="font-semibold break-words text-danger">
          {t.aprobar.conflicto}: {d.conflicto}
        </p>
      )}
      {rechazando ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={async (e: FormEvent) => {
            e.preventDefault();
            await accion.correr(() => rechazar({ discountId: d._id, motivo: motivo.trim() === "" ? undefined : motivo }), t.aprobar.rechazado);
          }}
        >
          <label className={etiqueta}>
            {t.aprobar.motivoRechazo}
            <input className={campo} value={motivo} maxLength={200} onChange={(e) => setMotivo(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-3">
            <button type="submit" className={botonPeligro} disabled={accion.pendiente}>
              {t.aprobar.confirmarRechazo}
            </button>
            <button type="button" className={botonSecundario} onClick={() => setRechazando(false)}>
              {t.aprobar.volver}
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-3">
          {puedeAprobar(d) && (
            <button
              type="button"
              className={botonPrincipal}
              disabled={accion.pendiente}
              onClick={() => accion.correr(() => aprobar({ discountId: d._id }), t.aprobar.aprobado)}
            >
              {t.aprobar.aprobar}
            </button>
          )}
          <button type="button" className={botonPeligro} disabled={accion.pendiente} onClick={() => setRechazando(true)}>
            {t.aprobar.rechazar}
          </button>
        </div>
      )}
      <Avisos error={accion.error} hecho={accion.hecho} />
    </li>
  );
}

function Limites({ mensajes }: { mensajes: MensajesApi }) {
  const config = useQuery(api.configuracion.limitesDescuento, {});
  return (
    <section aria-labelledby="limites" className="flex flex-col gap-4">
      <h2 id="limites" className="text-2xl font-bold">
        {t.limites.titulo}
      </h2>
      <p className="text-sm text-text-muted">{t.limites.intro}</p>
      <p className="font-semibold">{t.limites.apagadoPorDefecto}</p>
      {config === undefined ? (
        <p role="status" className="text-text-muted">
          {t.cargando}
        </p>
      ) : (
        <FormularioLimites inicial={config} mensajes={mensajes} />
      )}
    </section>
  );
}

function FormularioLimites({
  inicial,
  mensajes,
}: {
  inicial: FunctionReturnType<typeof api.configuracion.limitesDescuento>;
  mensajes: MensajesApi;
}) {
  const guardar = useMutation(api.configuracion.guardarLimitesDescuento);
  const accion = useAccion(mensajes);
  const [activo, setActivo] = useState(inicial.activo);
  const [filas, setFilas] = useState<FilaLimite[]>(() => filasDeLimites(inicial.roles));
  const [local, setLocal] = useState<string | null>(null);

  function cambiar(rol: string, parte: Partial<FilaLimite>) {
    setFilas((fs) => fs.map((f) => (f.rol === rol ? { ...f, ...parte } : f)));
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const r = convertirLimites(activo, filas);
    if (!r.ok) {
      setLocal(r.mensaje);
      return;
    }
    setLocal(null);
    await accion.correr(() => guardar(r.valor), t.limites.guardado);
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      <label className={`${tarjeta} flex items-center gap-3 font-semibold`}>
        <input type="checkbox" role="switch" className="size-6" checked={activo} onChange={(e) => setActivo(e.target.checked)} />
        <span>
          {t.limites.interruptor}: {activo ? t.limites.prendido : t.limites.apagado}
        </span>
      </label>
      <div className="flex flex-col gap-3">
        {filas.map((f) => (
          <div key={f.rol} className={`${tarjeta} flex flex-wrap items-end gap-3 lg:grid lg:grid-cols-[7rem_1fr_1fr]`}>
            <p className="min-w-32 font-semibold lg:min-w-0 lg:self-center">{f.nombre}</p>
            <label className={etiqueta}>
              {t.limites.porcentaje}
              <input
                className={campo}
                inputMode="decimal"
                maxLength={6}
                placeholder={t.limites.sinTope}
                value={f.porcentaje}
                onChange={(e) => cambiar(f.rol, { porcentaje: e.target.value })}
              />
            </label>
            <label className={etiqueta}>
              {t.limites.monto}
              <input
                className={campo}
                inputMode="decimal"
                placeholder={t.limites.sinTope}
                value={f.monto}
                onChange={(e) => cambiar(f.rol, { monto: e.target.value })}
              />
            </label>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-3">
        <div>
          <button type="submit" className={botonPrincipal} disabled={accion.pendiente}>
            {t.limites.guardar}
          </button>
        </div>
        <Avisos error={local ?? accion.error} hecho={accion.hecho} />
      </div>
    </form>
  );
}
