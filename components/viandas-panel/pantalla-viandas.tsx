"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useState } from "react";
import type { MensajesApi } from "@/bars";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { etiquetaDia } from "@/convex/_lib/viandas";
import { accionesDe, etiquetaFranja, hoyDelBar, moverFecha, precioTexto } from "@/lib/viandas-panel/logica";

type Lista = FunctionReturnType<typeof api.viandasPanel.lista>;
type Pedido = Lista["pedidos"][number];

const ESTADOS: Record<string, string> = {
  aceptado: "Aceptado",
  listo: "Listo para retirar",
  entregado: "Entregado",
  cancelado: "Cancelado",
};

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
    <div className="flex flex-col gap-8 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h1 className="text-2xl font-bold">Viandas</h1>
        {puedeEditarMenu && (
          <Link href="/panel/viandas/menu" className={botonSecundario}>
            Menú y horario
          </Link>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={botonSecundario} onClick={() => setElegida(moverFecha(fecha, -1))}>
          Día anterior
        </button>
        <p className="min-w-40 text-center text-lg font-bold" aria-live="polite">
          {etiquetaDia(fecha)}
          {fecha === hoy ? " (hoy)" : ""}
        </p>
        <button type="button" className={botonSecundario} onClick={() => setElegida(moverFecha(fecha, 1))}>
          Día siguiente
        </button>
        {fecha !== hoy && (
          <button type="button" className={botonSecundario} onClick={() => setElegida(null)}>
            Ir a hoy
          </button>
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
  return (
    <section aria-labelledby="para-cocinar" className="flex flex-col gap-4">
      <h2 id="para-cocinar" className="text-xl font-bold">
        Para cocinar
      </h2>
      {lista.totales.length === 0 ? (
        <p className="text-text-muted">No hay viandas para cocinar este día.</p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {lista.totales.map((t) => (
            <li key={t.plato} className="flex flex-col gap-3 rounded-md border-2 border-rule bg-surface p-4">
              <p className="text-xl font-bold">
                {t.cantidad} × {t.plato}
              </p>
              {t.guarniciones.length > 0 && (
                <ul className="flex flex-col gap-1">
                  {t.guarniciones.map((g) => (
                    <li key={g.guarnicion} className="text-lg">
                      <span className="font-bold">{g.cantidad}</span> con {g.guarnicion}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ListaDelDia({ lista, permisos, mensajes }: { lista: Lista; permisos: readonly string[]; mensajes: MensajesApi }) {
  return (
    <section aria-labelledby="lista-del-dia" className="flex flex-col gap-6">
      <h2 id="lista-del-dia" className="text-xl font-bold">
        Lista del día
      </h2>
      <p className="text-text-muted">
        Retiro {etiquetaFranja(lista.retiro)} · Cierre de pedidos: {lista.cierre}
      </p>
      {lista.pedidos.length === 0 ? (
        <p className="text-text-muted">No hay pedidos para este día.</p>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {lista.pedidos.map((p) => (
            <TarjetaPedido key={p._id} pedido={p} permisos={permisos} mensajes={mensajes} />
          ))}
        </ul>
      )}
    </section>
  );
}

function TarjetaPedido({ pedido, permisos, mensajes }: { pedido: Pedido; permisos: readonly string[]; mensajes: MensajesApi }) {
  const marcarListo = useMutation(api.viandasPanel.marcarListo);
  const entregar = useMutation(api.viandasPanel.entregarYCobrar);
  const cancelar = useMutation(api.viandasPanel.cancelar);
  const accion = useAccion(mensajes);
  const [cancelando, setCancelando] = useState(false);
  const [cobrando, setCobrando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const id: Id<"orders"> = pedido._id;
  const acciones = accionesDe(pedido.estado, permisos);

  return (
    <li
      className={`flex flex-col gap-3 rounded-md border-2 bg-surface p-4 ${pedido.estado === "cancelado" ? "border-rule opacity-70" : "border-rule"}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-lg font-bold">{pedido.nombre}</p>
        <p className="font-semibold">{ESTADOS[pedido.estado] ?? pedido.estado}</p>
      </div>
      <a href={`tel:${pedido.telefono}`} className="font-semibold underline">
        {pedido.telefono}
      </a>
      <p className="text-lg font-semibold">
        {pedido.cantidad} × {pedido.plato}
        {pedido.guarnicion ? ` con ${pedido.guarnicion}` : ""}
      </p>
      <p>
        <span className="font-semibold">Pago:</span> {pedido.pago === "online" ? "Pagado online" : "Al retirar"}
        {pedido.pago !== "online" && (
          <>
            {" · "}
            <span className={pedido.cobrado ? "font-semibold text-success" : ""}>{pedido.cobrado ? "Cobrado" : "No cobrado"}</span>
          </>
        )}
      </p>
      {"total" in pedido && typeof pedido.total === "number" && <p className="font-bold">Total: {precioTexto(pedido.total)}</p>}
      {pedido.motivoCancelacion && <p className="text-sm italic">Motivo: {pedido.motivoCancelacion}</p>}

      {acciones.length > 0 && !cancelando && !cobrando && (
        <div className="mt-1 flex flex-wrap gap-3">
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
            <button type="button" className={botonPeligro} disabled={accion.pendiente} onClick={() => setCancelando(true)}>
              Cancelar
            </button>
          )}
        </div>
      )}
      {cobrando && (
        <div className="mt-1 flex flex-col gap-3">
          <p className="font-semibold">¿Cómo se cobró?</p>
          <div className="flex flex-wrap gap-3">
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
        <form
          className="mt-1 flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await accion.correr(() => cancelar({ orderId: id, motivo }), "")) setCancelando(false);
          }}
        >
          <label className={etiqueta}>
            Motivo de la cancelación
            <input className={campo} value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)} required />
          </label>
          <div className="flex flex-wrap gap-3">
            <button type="submit" className={botonPeligro} disabled={accion.pendiente}>
              Confirmar cancelación
            </button>
            <button type="button" className={botonSecundario} onClick={() => setCancelando(false)}>
              Volver
            </button>
          </div>
        </form>
      )}
      <Avisos error={accion.error} hecho={null} />
    </li>
  );
}

