"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useState } from "react";
import type { MensajesApi } from "@/bars";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { Menu } from "@/components/panel/menu";
import { botonTexto, EncabezadoPanel, EncabezadoSeccion, Estado, filaPanel, pantallaPanel, Ventana } from "@/components/panel/piezas";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { etiquetaDia } from "@/convex/_lib/viandas";
import { accionesDe, etiquetaFranja, hoyDelBar, moverFecha, precioTexto } from "@/lib/viandas-panel/logica";

type Lista = FunctionReturnType<typeof api.viandasPanel.lista>;
type Pedido = Lista["pedidos"][number];

const ESTADOS: Record<string, { texto: string; tono: "atento" | "bien" | "apagado" }> = {
  aceptado: { texto: "Aceptado", tono: "atento" },
  listo: { texto: "Listo para retirar", tono: "bien" },
  entregado: { texto: "Entregado", tono: "apagado" },
  cancelado: { texto: "Cancelado", tono: "apagado" },
};
const flechaDia = "flex size-11 flex-none items-center justify-center rounded-xl border border-rule text-xl hover:text-primary";

/** `/panel/viandas`: lista del día y totales para cocina (S5), acciones por estado (S12). */
export function PantallaViandas({ zonaHoraria, mensajes }: { zonaHoraria: string; mensajes: MensajesApi }) {
  const acceso = useAcceso();
  const permisos = acceso?.permisos ?? [];
  const puedeEditarMenu = permisos.includes("products.write");
  // `null` hasta que el usuario navega: entonces rige el "hoy" del bar calculado al montar.
  const [hoy] = useState(() => hoyDelBar(Date.now(), zonaHoraria));
  const [elegida, setElegida] = useState<string | null>(null);
  const fecha = elegida ?? hoy;
  const lista = useQuery(api.viandasPanel.lista, { fecha });

  return (
    <div className={pantallaPanel}>
      <EncabezadoPanel titulo="Viandas">
        {puedeEditarMenu && (
          <Link href="/panel/viandas/menu" className={botonSecundario}>
            Menú y horario
          </Link>
        )}
      </EncabezadoPanel>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <div className="flex items-center gap-2">
          <button type="button" className={flechaDia} aria-label="Día anterior" onClick={() => setElegida(moverFecha(fecha, -1))}>
            ‹
          </button>
          <p className="min-w-36 text-center text-lg font-bold" aria-live="polite">
            {etiquetaDia(fecha)}
            {fecha === hoy ? " (hoy)" : ""}
          </p>
          <button type="button" className={flechaDia} aria-label="Día siguiente" onClick={() => setElegida(moverFecha(fecha, 1))}>
            ›
          </button>
          {fecha !== hoy && (
            <button type="button" className={botonTexto} onClick={() => setElegida(null)}>
              Hoy
            </button>
          )}
        </div>
        {lista && (
          <p className="text-sm text-text-muted">
            Retiro {etiquetaFranja(lista.retiro)} · Cierre de pedidos: {lista.cierre}
          </p>
        )}
      </div>

      {lista === undefined ? (
        <p role="status" className="text-text-muted">
          Cargando viandas…
        </p>
      ) : (
        <>
          <Totales lista={lista} />
          <ListaDelDia lista={lista} permisos={permisos} mensajes={mensajes} />
        </>
      )}
    </div>
  );
}

function Totales({ lista }: { lista: Lista }) {
  const total = lista.totales.reduce((suma, t) => suma + t.cantidad, 0);
  return (
    <section aria-labelledby="para-cocinar">
      <EncabezadoSeccion id="para-cocinar" titulo="Para cocinar" detalle={total > 0 ? `${total} en total` : undefined} />
      {lista.totales.length === 0 ? (
        <p className="px-2 py-3 text-text-muted">No hay viandas para cocinar este día.</p>
      ) : (
        <ul className="grid gap-x-8 md:grid-cols-2">
          {lista.totales.map((t) => (
            <li key={t.plato} className="flex items-baseline gap-3 border-b border-rule px-2 py-3">
              <span className="cifras min-w-12 flex-none text-right text-4xl font-bold">{t.cantidad}</span>
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <p className="text-xl font-bold">{t.plato}</p>
                {t.guarniciones.length > 0 && (
                  <ul className="flex flex-wrap gap-x-5 text-lg">
                    {t.guarniciones.map((g) => (
                      <li key={g.guarnicion}>
                        <span className="cifras font-bold">{g.cantidad}</span> con {g.guarnicion}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ListaDelDia({ lista, permisos, mensajes }: { lista: Lista; permisos: readonly string[]; mensajes: MensajesApi }) {
  return (
    <section aria-labelledby="lista-del-dia">
      <EncabezadoSeccion id="lista-del-dia" titulo="Lista del día" />
      {lista.pedidos.length === 0 ? (
        <p className="px-2 py-3 text-text-muted">No hay pedidos para este día.</p>
      ) : (
        <ul>
          {lista.pedidos.map((p) => (
            <FilaPedido key={p._id} pedido={p} permisos={permisos} mensajes={mensajes} />
          ))}
        </ul>
      )}
    </section>
  );
}

function FilaPedido({ pedido, permisos, mensajes }: { pedido: Pedido; permisos: readonly string[]; mensajes: MensajesApi }) {
  const marcarListo = useMutation(api.viandasPanel.marcarListo);
  const entregar = useMutation(api.viandasPanel.entregarYCobrar);
  const cancelar = useMutation(api.viandasPanel.cancelar);
  const accion = useAccion(mensajes);
  const [cancelando, setCancelando] = useState(false);
  const [cobrando, setCobrando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const id: Id<"orders"> = pedido._id;
  const acciones = accionesDe(pedido.estado, permisos);
  const estado = ESTADOS[pedido.estado] ?? { texto: pedido.estado, tono: "apagado" as const };

  return (
    <li className={`${filaPanel} flex flex-wrap items-center gap-x-4 gap-y-2`}>
      <div className={`min-w-0 flex-1 basis-64 [overflow-wrap:anywhere] ${pedido.estado === "cancelado" ? "text-text-muted" : ""}`}>
        <div className="flex flex-wrap items-center gap-x-3">
          <p className="text-lg font-bold">{pedido.nombre}</p>
          <Estado tono={estado.tono}>{estado.texto}</Estado>
        </div>
        <p className="font-semibold">
          {pedido.cantidad} × {pedido.plato}
          {pedido.guarnicion ? ` con ${pedido.guarnicion}` : ""}
        </p>
        <div className="flex flex-wrap items-center gap-x-4 text-sm text-text-muted">
          <p>
            {pedido.pago === "online" ? "Pagado online" : `Al retirar · ${pedido.cobrado ? "Cobrado" : "No cobrado"}`}
            {"total" in pedido && typeof pedido.total === "number" && (
              <>
                {" · "}
                <span className="cifras font-bold text-text">{precioTexto(pedido.total)}</span>
              </>
            )}
          </p>
          <a href={`tel:${pedido.telefono}`} className="inline-flex min-h-11 items-center underline">
            {pedido.telefono}
          </a>
        </div>
        {pedido.motivoCancelacion && <p className="text-sm italic">Motivo: {pedido.motivoCancelacion}</p>}
      </div>

      {acciones.length > 0 && !cobrando && (
        <div className="ml-auto flex items-center gap-2">
          {acciones.includes("listo") && (
            <button type="button" className={botonPrincipal} disabled={accion.pendiente} onClick={() => accion.correr(() => marcarListo({ orderId: id }), "")}>
              Listo
            </button>
          )}
          {acciones.includes("entregar") && (
            <button
              type="button"
              className={botonPrincipal}
              disabled={accion.pendiente}
              onClick={() => (pedido.pago === "online" ? accion.correr(() => entregar({ orderId: id }), "") : setCobrando(true))}
            >
              {pedido.pago === "online" ? "Entregar" : "Entregar y cobrar"}
            </button>
          )}
          {acciones.includes("cancelar") && (
            <Menu
              etiqueta={`Opciones de ${pedido.nombre}`}
              claseBoton={`${botonTexto} min-w-11 justify-center`}
              deshabilitado={accion.pendiente}
              opciones={[{ texto: "Cancelar pedido", peligro: true, alElegir: () => setCancelando(true) }]}
            >
              <span aria-hidden="true" className="text-xl">
                ⋯
              </span>
            </Menu>
          )}
        </div>
      )}
      {cobrando && (
        <div className="flex basis-full flex-col gap-2">
          <p className="font-semibold">¿Cómo se cobró?</p>
          <div className="flex flex-wrap gap-2">
            {(["efectivo", "transferencia"] as const).map((medio) => (
              <button
                key={medio}
                type="button"
                className={botonPrincipal}
                disabled={accion.pendiente}
                onClick={async () => {
                  if (await accion.correr(() => entregar({ orderId: id, medio }), "")) setCobrando(false);
                }}
              >
                {medio === "efectivo" ? "Efectivo" : "Transferencia"}
              </button>
            ))}
            <button type="button" className={botonSecundario} onClick={() => setCobrando(false)}>
              Volver
            </button>
          </div>
        </div>
      )}
      {cancelando && (
        <Ventana titulo={`Cancelar el pedido de ${pedido.nombre}`} alCerrar={() => setCancelando(false)}>
          <form
            className="flex flex-col gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await accion.correr(() => cancelar({ orderId: id, motivo }), "")) setCancelando(false);
            }}
          >
            <label className={etiqueta}>
              Motivo de la cancelación
              <input className={campo} value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)} required />
            </label>
            <Avisos error={accion.error} hecho={null} />
            <div className="flex flex-wrap justify-between gap-2">
              <button type="button" className={botonSecundario} onClick={() => setCancelando(false)}>
                Volver
              </button>
              <button type="submit" className={botonPeligro} disabled={accion.pendiente}>
                Confirmar cancelación
              </button>
            </div>
          </form>
        </Ventana>
      )}
      {/* Con la ventana abierta el error va adentro; si se cierra, queda en la fila. */}
      {!cancelando && accion.error && (
        <div className="basis-full">
          <Avisos error={accion.error} hecho={null} />
        </div>
      )}
    </li>
  );
}
