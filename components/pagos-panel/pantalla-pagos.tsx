"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import type { MensajesApi } from "@/bars";
import { botonPeligro, botonPrincipal, botonSecundario, botonSeleccionado, campo, etiqueta } from "@/components/acceso/estilos";
import { useAcceso } from "@/components/acceso/contexto";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { ReimprimirRecibo } from "@/components/recibos/lista-recibos";
import type { ConfigRecibo } from "@/lib/recibos/pdf";
import { api } from "@/convex/_generated/api";
import { centavosATexto, formatearPesos } from "@/lib/carta/dinero";
import { formatearFecha } from "@/lib/auditoria/formato";
import { textosPagosRevision } from "@/bars/la-cautiva/textos-pagos-revision";
import { SelectorMotivo } from "@/components/motivos/selector-motivo";
import { MOTIVOS_DEVOLUCION } from "@/lib/motivos/motivos";
import { filtrarPagos } from "@/lib/pagos-panel/filtrar";
import { explicarRevision } from "@/lib/pagos-panel/revision";
import { ESTADOS_DEVOLUCION, ESTADOS_PAGO, MEDIOS_PAGO, montoDeDevolucion, restanteDeDevolucion } from "@/lib/pagos/devolucion";

type Pago = FunctionReturnType<typeof api.devoluciones.lista>[number];

/** `/panel/pagos`: pagos recientes (los que están en revisión primero) y devoluciones (S7). */
export function PantallaPagos({ zonaHoraria, mensajes, recibo }: { zonaHoraria: string; mensajes: MensajesApi; recibo: ConfigRecibo }) {
  const pagos = useQuery(api.devoluciones.lista, {});
  const [busqueda, setBusqueda] = useState("");
  const [soloRevision, setSoloRevision] = useState(false);
  const visibles = pagos === undefined ? [] : filtrarPagos(pagos, busqueda, soloRevision);
  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6">
      <h1 className="cartel text-4xl">Pagos</h1>
      {pagos === undefined ? (
        <p role="status" className="text-text-muted">
          Cargando pagos…
        </p>
      ) : pagos.length === 0 ? (
        <p className="text-text-muted">Todavía no hay pagos para mostrar.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <label className={`${etiqueta} min-w-60 flex-1`}>
              Buscar por cliente o monto
              <input
                type="search"
                className={campo}
                value={busqueda}
                placeholder="Ej.: María o 12000"
                onChange={(e) => setBusqueda(e.target.value)}
              />
            </label>
            <button
              type="button"
              aria-pressed={soloRevision}
              className={soloRevision ? botonSeleccionado : botonSecundario}
              onClick={() => setSoloRevision((v) => !v)}
            >
              Solo en revisión
            </button>
          </div>
          {visibles.length === 0 ? (
            <p role="status" className="text-text-muted">
              Ningún pago coincide con la búsqueda.
            </p>
          ) : (
            <ul className="grid min-w-0 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
              {visibles.map((p) => (
                <TarjetaPago key={p._id} pago={p} zonaHoraria={zonaHoraria} mensajes={mensajes} recibo={recibo} />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function TarjetaPago({ pago, zonaHoraria, mensajes, recibo }: { pago: Pago; zonaHoraria: string; mensajes: MensajesApi; recibo: ConfigRecibo }) {
  const devolver = useMutation(api.devoluciones.devolver);
  const resolver = useMutation(api.devoluciones.resolverRevision);
  const accion = useAccion(mensajes);
  const [abierto, setAbierto] = useState(false);
  const [monto, setMonto] = useState("");
  const [motivo, setMotivo] = useState<string | null>(null);
  const [resolviendo, setResolviendo] = useState(false);
  const [motivoResolver, setMotivoResolver] = useState("");
  const puedeReimprimir = useAcceso()?.permisos.includes("payments.register") ?? false;
  const restante = restanteDeDevolucion(pago);
  const centavos = montoDeDevolucion(monto, restante);
  const explicacion = pago.revision !== null ? explicarRevision({ motivo: pago.revision, codigo: pago.revisionCodigo }) : null;

  return (
    <li className={`papel flex min-w-0 flex-col gap-3 p-3 sm:p-5 ${pago.revision !== null ? "border-2 border-danger" : ""}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="cartel min-w-0 text-xl [overflow-wrap:anywhere]">{pago.pedido.cliente}</p>
        <p className="font-sans text-xl font-bold tabular-nums">{formatearPesos(pago.monto)}</p>
      </div>
      <p className="border-t border-ornament/40 pt-3 break-words text-text-muted">
        {MEDIOS_PAGO[pago.medio] ?? pago.medio} · {ESTADOS_PAGO[pago.estado] ?? pago.estado} · {formatearFecha(pago.creadoEn, zonaHoraria)}
        {pago.registradoPor !== null ? ` · Cargó ${pago.registradoPor}` : ""}
      </p>
      {pago.revision !== null && explicacion !== null && (
        <div className="flex min-w-0 flex-col gap-2">
          <p role="alert" className="font-semibold break-words text-danger">
            En revisión: {explicacion.explicacion}
          </p>
          <details className="text-sm text-text-muted">
            <summary className="cursor-pointer">{textosPagosRevision.detalle}</summary>
            <p className="mt-1 break-words [overflow-wrap:anywhere]">{pago.revision}</p>
          </details>
          {!resolviendo ? (
            <div>
              <button type="button" className={botonSecundario} onClick={() => setResolviendo(true)}>
                {textosPagosRevision.solucionar}
              </button>
            </div>
          ) : (
            <form
              className="flex flex-col gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                if (motivoResolver.trim() === "") return;
                if (await accion.correr(() => resolver({ paymentId: pago._id, motivo: motivoResolver }), textosPagosRevision.hecho)) {
                  setResolviendo(false);
                  setMotivoResolver("");
                }
              }}
            >
              <label className={etiqueta}>
                {textosPagosRevision.motivoEtiqueta}
                <input
                  className={campo}
                  value={motivoResolver}
                  maxLength={500}
                  placeholder={textosPagosRevision.motivoAyuda}
                  onChange={(e) => setMotivoResolver(e.target.value)}
                  required
                />
              </label>
              <div className="flex flex-wrap gap-3">
                <button type="submit" className={botonPrincipal} disabled={accion.pendiente || motivoResolver.trim() === ""}>
                  {textosPagosRevision.confirmar}
                </button>
                <button type="button" className={botonSecundario} onClick={() => { setResolviendo(false); setMotivoResolver(""); }}>
                  {textosPagosRevision.volver}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
      {pago.devuelto > 0 && <p className="font-sans font-semibold tabular-nums">Devuelto: {formatearPesos(pago.devuelto)}</p>}
      {pago.devoluciones.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {pago.devoluciones.map((d) => (
            <li key={d._id} className="break-words [overflow-wrap:anywhere]">
              <span className="font-semibold">{formatearPesos(d.monto)}</span> · {ESTADOS_DEVOLUCION[d.estado] ?? d.estado} · {d.motivo}
            </li>
          ))}
        </ul>
      )}

      {puedeReimprimir && <ReimprimirRecibo paymentId={pago._id} config={recibo} />}

      {pago.puedeDevolver && !abierto && (
        <div>
          <button type="button" className={botonSecundario} onClick={() => setAbierto(true)}>
            Devolver
          </button>
        </div>
      )}
      {pago.puedeDevolver && abierto && (
        <form
          className="flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (centavos === null || motivo === null) return;
            if (await accion.correr(() => devolver({ paymentId: pago._id, monto: centavos, motivo }), "Devolución registrada.")) {
              setAbierto(false);
              setMonto("");
              setMotivo(null);
            }
          }}
        >
          <label className={etiqueta}>
            Monto a devolver (en pesos, hasta {formatearPesos(restante)})
            <input className={campo} inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} required />
          </label>
          <div>
            <button type="button" className={botonSecundario} onClick={() => setMonto(centavosATexto(restante))}>
              Devolver todo
            </button>
          </div>
          <SelectorMotivo motivos={MOTIVOS_DEVOLUCION} legend="Motivo de la devolución" onChange={setMotivo} />
          {monto !== "" && centavos === null && (
            <p role="alert" className="font-semibold text-danger">
              Ingresá un monto válido, mayor a cero y de hasta {formatearPesos(restante)}.
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button type="submit" className={botonPeligro} disabled={accion.pendiente || centavos === null || motivo === null}>
              Confirmar devolución
            </button>
            <button
              type="button"
              className={botonSecundario}
              onClick={() => {
                setAbierto(false);
                setMotivo(null);
              }}
            >
              Volver
            </button>
          </div>
        </form>
      )}
      <Avisos error={accion.error} hecho={accion.hecho} />
    </li>
  );
}
