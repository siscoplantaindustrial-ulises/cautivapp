"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState, type FormEvent, type ReactNode } from "react";
import type { MensajesApi } from "@/bars";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta } from "@/components/acceso/estilos";
import { useAcceso } from "@/components/acceso/contexto";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { ReimprimirRecibo } from "@/components/recibos/lista-recibos";
import type { ConfigRecibo } from "@/lib/recibos/pdf";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { centavosATexto, formatearPesos } from "@/lib/carta/dinero";
import { formatearFecha } from "@/lib/auditoria/formato";
import { textosPagosRevision } from "@/bars/la-cautiva/textos-pagos-revision";
import { SelectorMotivo } from "@/components/motivos/selector-motivo";
import {
  botonFila,
  EncabezadoPanel,
  Estado,
  filaPanel,
  PanelLateral,
  pantallaPanel,
  PestanasVista,
  PiePanel,
} from "@/components/panel/piezas";
import { MOTIVOS_DEVOLUCION } from "@/lib/motivos/motivos";
import { filtrarPagos } from "@/lib/pagos-panel/filtrar";
import { explicarRevision } from "@/lib/pagos-panel/revision";
import { ESTADOS_DEVOLUCION, ESTADOS_PAGO, MEDIOS_PAGO, montoDeDevolucion, restanteDeDevolucion } from "@/lib/pagos/devolucion";

type Pago = FunctionReturnType<typeof api.devoluciones.lista>[number];

/** `/panel/pagos`: pagos recientes (los que están en revisión primero) y devoluciones (S7). */
export function PantallaPagos({ zonaHoraria, mensajes, recibo }: { zonaHoraria: string; mensajes: MensajesApi; recibo: ConfigRecibo }) {
  const pagos = useQuery(api.devoluciones.lista, {});
  const [busqueda, setBusqueda] = useState("");
  const [vista, setVista] = useState<"todos" | "revision">("todos");
  const [abiertoId, setAbiertoId] = useState<Id<"payments"> | null>(null);
  // La acción vive acá: el panel se desmonta al cerrar (o cuando el pago sale de la lista) y el aviso no se puede perder.
  const accion = useAccion(mensajes);
  const [avisoDe, setAvisoDe] = useState<{ id: Id<"payments">; cliente: string } | null>(null);
  const visibles = pagos === undefined ? [] : filtrarPagos(pagos, busqueda, vista === "revision");
  const abierto = pagos?.find((p) => p._id === abiertoId);
  if (abiertoId !== null && pagos !== undefined && abierto === undefined) setAbiertoId(null);

  function abrir(id: Id<"payments">) {
    if (!accion.pendiente) setAvisoDe(null);
    setAbiertoId(id);
  }

  async function correr(pago: Pago, mutacion: () => Promise<unknown>, hecho: string) {
    setAvisoDe({ id: pago._id, cliente: pago.pedido.cliente });
    return accion.correr(mutacion, hecho);
  }

  // Un aviso de otro pago se muestra con el nombre del cliente, para que no se confunda con el que está a la vista.
  const conCliente = (texto: string | null) =>
    texto === null || avisoDe === null || avisoDe.id === abierto?._id ? texto : `${avisoDe.cliente}: ${texto}`;
  const avisos = avisoDe !== null && <Avisos error={conCliente(accion.error)} hecho={conCliente(accion.hecho)} />;

  return (
    <div className={pantallaPanel}>
      <EncabezadoPanel titulo="Pagos">
        {pagos !== undefined && pagos.length > 0 && (
          <input
            type="search"
            className={`${campo} sm:w-72`}
            aria-label="Buscar por cliente o monto"
            placeholder="Cliente o monto"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
        )}
      </EncabezadoPanel>
      {!abierto && avisos}
      {pagos === undefined ? (
        <p role="status" className="text-text-muted">
          Cargando pagos…
        </p>
      ) : pagos.length === 0 ? (
        <p className="text-text-muted">Todavía no hay pagos para mostrar.</p>
      ) : (
        <div className="flex min-w-0 flex-col">
          <PestanasVista
            etiqueta="Filtrar pagos"
            opciones={[
              { valor: "todos", texto: "Todos" },
              { valor: "revision", texto: "Solo en revisión" },
            ]}
            valor={vista}
            onCambio={setVista}
          />
          {visibles.length === 0 ? (
            <p role="status" className="py-8 text-text-muted">
              Ningún pago coincide con la búsqueda.
            </p>
          ) : (
            <ul className="flex min-w-0 flex-col">
              {visibles.map((p) => (
                <FilaPago key={p._id} pago={p} zonaHoraria={zonaHoraria} seleccionado={p._id === abiertoId} onAbrir={() => abrir(p._id)} />
              ))}
            </ul>
          )}
        </div>
      )}
      {abierto && (
        <DetallePago
          key={abierto._id}
          pago={abierto}
          zonaHoraria={zonaHoraria}
          recibo={recibo}
          pendiente={accion.pendiente}
          avisos={avisos}
          correr={correr}
          onCerrar={() => setAbiertoId(null)}
        />
      )}
    </div>
  );
}

function EstadoPago({ pago }: { pago: Pago }) {
  // En revisión el único color fuerte de la fila es el del aviso.
  const tono = pago.revision !== null ? "apagado" : pago.estado === "approved" ? "bien" : pago.estado === "partially_refunded" ? "atento" : "apagado";
  return <Estado tono={tono}>{ESTADOS_PAGO[pago.estado] ?? pago.estado}</Estado>;
}

const explicacionDe = (pago: Pago) =>
  pago.revision === null ? null : explicarRevision({ motivo: pago.revision, codigo: pago.revisionCodigo });

function FilaPago({ pago, zonaHoraria, seleccionado, onAbrir }: { pago: Pago; zonaHoraria: string; seleccionado: boolean; onAbrir: () => void }) {
  const revision = explicacionDe(pago);
  return (
    <li className={`${filaPanel} grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 ${seleccionado ? "bg-text/5" : ""}`}>
      <button type="button" className={`${botonFila} [overflow-wrap:anywhere]`} onClick={onAbrir}>
        <span className="block font-semibold">{pago.pedido.cliente}</span>
        <span className="block text-sm text-text-muted">
          {MEDIOS_PAGO[pago.medio] ?? pago.medio} · {formatearFecha(pago.creadoEn, zonaHoraria).slice(0, 16)}
        </span>
        {revision !== null && <span className="block text-sm font-semibold text-danger">En revisión: {revision.titulo}</span>}
      </button>
      <div className="flex flex-col items-end">
        <p className="cifras font-bold">{formatearPesos(pago.monto + pago.propina)}</p>
        {pago.propina > 0 && <p className="cifras text-sm text-text-muted">Propina {formatearPesos(pago.propina)}</p>}
        <EstadoPago pago={pago} />
      </div>
    </li>
  );
}

function DetallePago({
  pago,
  zonaHoraria,
  recibo,
  pendiente,
  avisos,
  correr,
  onCerrar,
}: {
  pago: Pago;
  zonaHoraria: string;
  recibo: ConfigRecibo;
  pendiente: boolean;
  avisos: ReactNode;
  correr: (pago: Pago, mutacion: () => Promise<unknown>, hecho: string) => Promise<boolean>;
  onCerrar: () => void;
}) {
  const devolver = useMutation(api.devoluciones.devolver);
  const resolver = useMutation(api.devoluciones.resolverRevision);
  const [modo, setModo] = useState<"ver" | "devolver" | "resolver">("ver");
  const [monto, setMonto] = useState("");
  const [motivo, setMotivo] = useState<string | null>(null);
  const [motivoResolver, setMotivoResolver] = useState("");
  const puedeReimprimir = useAcceso()?.permisos.includes("payments.register") ?? false;
  const restante = restanteDeDevolucion(pago);
  const centavos = montoDeDevolucion(monto, restante);
  const revision = explicacionDe(pago);
  const devolviendo = modo === "devolver" && pago.puedeDevolver;
  const resolviendo = modo === "resolver" && revision !== null;

  async function enviarDevolucion(e: FormEvent) {
    e.preventDefault();
    if (centavos === null || motivo === null) return;
    if (await correr(pago, () => devolver({ paymentId: pago._id, monto: centavos, motivo }), "Devolución registrada.")) {
      setModo("ver");
      setMonto("");
      setMotivo(null);
    }
  }

  async function enviarResolucion(e: FormEvent) {
    e.preventDefault();
    if (motivoResolver.trim() === "") return;
    if (await correr(pago, () => resolver({ paymentId: pago._id, motivo: motivoResolver }), textosPagosRevision.hecho)) {
      setModo("ver");
      setMotivoResolver("");
    }
  }

  return (
    // Elegir un motivo o «Devolver todo» no cuenta como escribir: con un formulario abierto, un clic afuera no cierra.
    <div
      className="contents"
      onClickCapture={(e) => {
        if (modo !== "ver" && e.target instanceof HTMLDialogElement) e.stopPropagation();
      }}
    >
      <PanelLateral titulo={pago.pedido.cliente} cerrar="Cerrar" alCerrar={onCerrar}>
        <div className="flex min-w-0 flex-col gap-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <p className="cifras text-2xl font-bold">{formatearPesos(pago.monto + pago.propina)}</p>
            <EstadoPago pago={pago} />
          </div>
          {pago.propina > 0 && (
            <p className="cifras text-sm text-text-muted">
              Consumo {formatearPesos(pago.monto)} · Propina {formatearPesos(pago.propina)}
            </p>
          )}
          <p className="break-words text-text-muted">
            {MEDIOS_PAGO[pago.medio] ?? pago.medio} · {formatearFecha(pago.creadoEn, zonaHoraria)}
            {pago.registradoPor !== null ? ` · Cargó ${pago.registradoPor}` : ""}
          </p>
          {pago.revision !== null && revision !== null && (
            <div className="flex min-w-0 flex-col gap-1 border-t border-rule pt-4">
              <p className="font-semibold break-words text-danger">En revisión: {revision.explicacion}</p>
              <details className="text-sm text-text-muted">
                <summary className="flex min-h-11 cursor-pointer items-center">{textosPagosRevision.detalle}</summary>
                <p className="break-words [overflow-wrap:anywhere]">{pago.revision}</p>
              </details>
            </div>
          )}
          {(pago.devuelto > 0 || pago.devoluciones.length > 0) && (
            <div className="flex flex-col border-t border-rule pt-4">
              {pago.devuelto > 0 && <p className="cifras font-semibold">Devuelto: {formatearPesos(pago.devuelto)}</p>}
              <ul className="flex flex-col text-sm">
                {pago.devoluciones.map((d) => (
                  <li key={d._id} className="border-b border-rule py-2 break-words [overflow-wrap:anywhere] last:border-b-0">
                    <span className="font-semibold">{formatearPesos(d.monto)}</span> · {ESTADOS_DEVOLUCION[d.estado] ?? d.estado} · {d.motivo}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {puedeReimprimir && (
            <div className="border-t border-rule pt-4">
              <ReimprimirRecibo paymentId={pago._id} config={recibo} />
            </div>
          )}
        </div>

        {devolviendo ? (
          <form className="flex flex-1 flex-col" aria-label="Devolver" onSubmit={enviarDevolucion}>
            <div className="flex flex-col gap-3 border-t border-rule p-5">
              <label className={etiqueta}>
                Monto a devolver (en pesos, hasta {formatearPesos(restante)})
                <input className={`${campo} cifras`} inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} required autoFocus />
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
            </div>
            <PiePanel avisos={avisos}>
              <button
                type="button"
                className={botonSecundario}
                onClick={() => {
                  setModo("ver");
                  setMotivo(null);
                }}
              >
                Volver
              </button>
              <button type="submit" className={botonPeligro} disabled={pendiente || centavos === null || motivo === null}>
                Confirmar devolución
              </button>
            </PiePanel>
          </form>
        ) : resolviendo ? (
          <form className="flex flex-1 flex-col" aria-label={textosPagosRevision.solucionar} onSubmit={enviarResolucion}>
            <div className="border-t border-rule p-5">
              <label className={etiqueta}>
                {textosPagosRevision.motivoEtiqueta}
                <input
                  className={campo}
                  value={motivoResolver}
                  maxLength={500}
                  placeholder={textosPagosRevision.motivoAyuda}
                  onChange={(e) => setMotivoResolver(e.target.value)}
                  required
                  autoFocus
                />
              </label>
            </div>
            <PiePanel avisos={avisos}>
              <button
                type="button"
                className={botonSecundario}
                onClick={() => {
                  setModo("ver");
                  setMotivoResolver("");
                }}
              >
                {textosPagosRevision.volver}
              </button>
              <button type="submit" className={botonPrincipal} disabled={pendiente || motivoResolver.trim() === ""}>
                {textosPagosRevision.confirmar}
              </button>
            </PiePanel>
          </form>
        ) : (
          (revision !== null || pago.puedeDevolver || avisos) && (
            <PiePanel avisos={avisos}>
              {pago.puedeDevolver && (
                <button type="button" className={botonSecundario} onClick={() => setModo("devolver")}>
                  Devolver
                </button>
              )}
              {revision !== null && (
                <button type="button" className={`${botonPrincipal} ml-auto`} onClick={() => setModo("resolver")}>
                  {textosPagosRevision.solucionar}
                </button>
              )}
            </PiePanel>
          )
        )}
      </PanelLateral>
    </div>
  );
}
