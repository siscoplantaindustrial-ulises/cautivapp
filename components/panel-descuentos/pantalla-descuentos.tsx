"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState, type FormEvent } from "react";
import type { BarCopy, MensajesApi } from "@/bars";
import { SinAcceso } from "@/components/acceso/sin-acceso";
import { textosPanelDescuentos as t } from "@/bars/la-cautiva/textos-panel-descuentos";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { BarraGuardar, botonTextoPeligro, EncabezadoPanel, filaPanel, pantallaPanel, PestanasVista, Ventana } from "@/components/panel/piezas";
import { api } from "@/convex/_generated/api";
import { formatearHora } from "@/lib/listos/hora";
import { formatearPesos } from "@/lib/carta/dinero";
import { etiquetaObjetivo, etiquetaValor, puedeAprobar } from "@/lib/descuentos-panel/filas";
import { convertirLimites, filasDeLimites, type FilaLimite } from "@/lib/descuentos-panel/limites";

type Vista = "aprobar" | "limites";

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
  const aprueba = permisos.includes("discounts.approve");
  const configura = permisos.includes("settings.manage");
  const [elegida, setElegida] = useState<Vista>("aprobar");
  if (!aprueba && !configura) {
    return <SinAcceso titulo={sinAcceso.titulo} texto={sinAcceso.texto} enlace={{ href: "/", label: sinAcceso.volver }} />;
  }
  const vista: Vista = !aprueba ? "limites" : !configura ? "aprobar" : elegida;
  return (
    <div className={pantallaPanel}>
      <EncabezadoPanel titulo={t.titulo} />
      {aprueba && configura && (
        <PestanasVista
          etiqueta={t.vistas}
          opciones={[
            { valor: "aprobar", texto: t.aprobar.titulo },
            { valor: "limites", texto: t.limites.titulo },
          ]}
          valor={vista}
          onCambio={setElegida}
        />
      )}
      {/* Las dos vistas quedan montadas: cambiar de una a otra no pierde lo escrito. */}
      {aprueba && (
        <div hidden={vista !== "aprobar"}>
          <Pendientes zonaHoraria={zonaHoraria} mensajes={mensajes} />
        </div>
      )}
      {configura && (
        <div hidden={vista !== "limites"}>
          <Limites mensajes={mensajes} />
        </div>
      )}
    </div>
  );
}

type Pendiente = FunctionReturnType<typeof api.descuentos.pendientes>[number];

function tituloDe(d: Pendiente): string {
  const mesa = d.mesaNumero === null ? t.aprobar.mesa : `${t.aprobar.mesa} ${d.mesaNumero}`;
  return `${mesa} · ${etiquetaObjetivo(d.alcance, d.itemNombre)}`;
}

function Pendientes({ zonaHoraria, mensajes }: { zonaHoraria: string; mensajes: MensajesApi }) {
  const lista = useQuery(api.descuentos.pendientes, {});
  const aprobar = useMutation(api.descuentos.aprobar);
  const rechazar = useMutation(api.descuentos.rechazar);
  // Los avisos viven acá y no en la fila: la fila se va de la lista al resolverse.
  const accion = useAccion(mensajes);
  const [ultimo, setUltimo] = useState<string | null>(null);
  const [rechazando, setRechazando] = useState<Pendiente | null>(null);
  const [motivos, setMotivos] = useState<Record<string, string>>({});

  if (lista === undefined) {
    return (
      <p role="status" className="text-text-muted">
        {t.cargando}
      </p>
    );
  }

  const enFila = lista.some((d) => d._id === ultimo);
  const motivo = rechazando ? (motivos[rechazando._id] ?? "") : "";

  return (
    <section aria-label={t.aprobar.titulo} className="flex flex-col gap-2">
      <Avisos error={enFila || rechazando ? null : accion.error} hecho={accion.hecho} />
      {lista.length === 0 ? (
        <p role="status" className="py-6 text-text-muted">
          {t.aprobar.vacio}
        </p>
      ) : (
        <ul className="flex flex-col">
          {lista.map((d) => (
            <FilaPendiente
              key={d._id}
              d={d}
              zonaHoraria={zonaHoraria}
              ocupado={accion.pendiente}
              error={d._id === ultimo && !rechazando ? accion.error : null}
              onAprobar={() => {
                setUltimo(d._id);
                void accion.correr(() => aprobar({ discountId: d._id }), t.aprobar.aprobado);
              }}
              onRechazar={() => setRechazando(d)}
            />
          ))}
        </ul>
      )}
      {rechazando && (
        <Ventana titulo={`${t.aprobar.rechazar}: ${tituloDe(rechazando)}`} alCerrar={() => setRechazando(null)}>
          <form
            className="flex flex-col gap-4"
            onSubmit={async (e: FormEvent) => {
              e.preventDefault();
              setUltimo(rechazando._id);
              const ok = await accion.correr(
                () => rechazar({ discountId: rechazando._id, motivo: motivo.trim() === "" ? undefined : motivo }),
                t.aprobar.rechazado,
              );
              if (ok) setRechazando(null);
            }}
          >
            <label className={etiqueta}>
              {t.aprobar.motivoRechazo}
              <input
                className={campo}
                value={motivo}
                maxLength={200}
                onChange={(e) => setMotivos((m) => ({ ...m, [rechazando._id]: e.target.value }))}
              />
            </label>
            <Avisos error={rechazando._id === ultimo ? accion.error : null} hecho={null} />
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className={botonSecundario} onClick={() => setRechazando(null)}>
                {t.aprobar.volver}
              </button>
              <button type="submit" className={botonPeligro} disabled={accion.pendiente}>
                {t.aprobar.confirmarRechazo}
              </button>
            </div>
          </form>
        </Ventana>
      )}
    </section>
  );
}

function FilaPendiente({
  d,
  zonaHoraria,
  ocupado,
  error,
  onAprobar,
  onRechazar,
}: {
  d: Pendiente;
  zonaHoraria: string;
  ocupado: boolean;
  error: string | null;
  onAprobar: () => void;
  onRechazar: () => void;
}) {
  const idTitulo = `descuento-${d._id}`;
  return (
    <li className={`${filaPanel} flex flex-col gap-2 md:flex-row md:items-center md:gap-6`}>
      <div className="min-w-0 flex-1 break-words">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <p id={idTitulo} className="min-w-0 font-semibold">
            {tituloDe(d)}
          </p>
          <p className="cifras font-bold">
            {etiquetaValor(d.tipo, d.valor)}
            {d.aprobable && d.tipo === "porcentaje" ? ` · ${formatearPesos(d.monto)}` : ""}
          </p>
        </div>
        <p className="text-sm">
          <span className="sr-only">{t.aprobar.motivo}: </span>
          {d.motivo}
        </p>
        <p className="text-sm text-text-muted">
          {t.aprobar.cargo}: {d.aplicadoPor?.nombre ?? "—"} · {t.aprobar.autorizo}: {d.autorizadoPor?.nombre ?? "—"} ·{" "}
          {formatearHora(d.creadoEn, zonaHoraria)}
        </p>
        {!puedeAprobar(d) && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {t.aprobar.conflicto}: {d.conflicto}
          </p>
        )}
        <Avisos error={error} hecho={null} />
      </div>
      <div className="flex flex-none items-center justify-end gap-3">
        <button type="button" className={botonTextoPeligro} aria-describedby={idTitulo} disabled={ocupado} onClick={onRechazar}>
          {t.aprobar.rechazar}
        </button>
        {puedeAprobar(d) && (
          <button type="button" className={botonPrincipal} aria-describedby={idTitulo} disabled={ocupado} onClick={onAprobar}>
            {t.aprobar.aprobar}
          </button>
        )}
      </div>
    </li>
  );
}

function Limites({ mensajes }: { mensajes: MensajesApi }) {
  const config = useQuery(api.configuracion.limitesDescuento, {});
  return (
    <section aria-label={t.limites.titulo}>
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
    <form onSubmit={enviar} className="flex max-w-2xl flex-col gap-4">
      <div>
        <label className="flex min-h-11 items-center gap-3 font-semibold">
          <input type="checkbox" role="switch" className="size-6 flex-none" checked={activo} onChange={(e) => setActivo(e.target.checked)} />
          <span>
            {t.limites.interruptor}: {activo ? t.limites.prendido : t.limites.apagado}
          </span>
        </label>
        <p className="text-sm text-text-muted">{activo ? t.limites.aprobadores : t.limites.sinEfecto}</p>
      </div>
      <table className="w-full table-fixed border-collapse text-left">
        <thead>
          <tr className="border-b border-rule text-sm text-text-muted">
            <th scope="col" className="w-[34%] py-2 pr-2 align-bottom font-semibold">
              {t.limites.rol}
            </th>
            <th scope="col" className="py-2 pr-2 align-bottom font-semibold">
              {t.limites.porcentaje}
            </th>
            <th scope="col" className="py-2 align-bottom font-semibold">
              {t.limites.monto}
            </th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.rol} className="border-b border-rule">
              <th scope="row" className="py-2 pr-2 text-sm font-semibold [overflow-wrap:anywhere] sm:text-base">
                {f.nombre}
              </th>
              <td className="py-2 pr-2">
                <input
                  className={campo}
                  aria-label={`${f.nombre}: ${t.limites.porcentaje}`}
                  inputMode="decimal"
                  maxLength={6}
                  placeholder={t.limites.sinTope}
                  value={f.porcentaje}
                  onChange={(e) => cambiar(f.rol, { porcentaje: e.target.value })}
                />
              </td>
              <td className="py-2">
                <input
                  className={campo}
                  aria-label={`${f.nombre}: ${t.limites.monto}`}
                  inputMode="decimal"
                  placeholder={t.limites.sinTope}
                  value={f.monto}
                  onChange={(e) => cambiar(f.rol, { monto: e.target.value })}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <BarraGuardar avisos={<Avisos error={local ?? accion.error} hecho={accion.hecho} />}>
        <button type="submit" className={botonPrincipal} disabled={accion.pendiente}>
          {t.limites.guardar}
        </button>
      </BarraGuardar>
    </form>
  );
}
