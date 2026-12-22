"use client";

import { useMutation } from "convex/react";
import type { BarCopy } from "@/bars";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPrincipal, insigniaAcento, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { useConsulta } from "@/components/sin-conexion/use-consulta";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { rellenar } from "@/lib/acceso/personal";
import { formatearHora } from "@/lib/listos/hora";

/** Pedidos listos pendientes de entrega (S6). Solo para quien tiene `orders.create`. */
export function ListosParaEntregar({ copy, zonaHoraria }: { copy: BarCopy; zonaHoraria: string }) {
  const permitido = useAcceso()?.permisos.includes("orders.create") ?? false;
  if (!permitido) return null;
  return <Listado copy={copy} zonaHoraria={zonaHoraria} />;
}

function Listado({ copy, zonaHoraria }: { copy: BarCopy; zonaHoraria: string }) {
  const textos = copy.listos;
  const pedidos = useConsulta(api.cocina.listosParaEntregar, {});
  const entregar = useMutation(api.orders.atenderPedido);
  const accion = useAccion(copy.erroresApi);

  return (
    <section className={`${tarjeta} flex flex-col gap-3`}>
      <div className="flex items-center gap-3">
        <h2 className="cartel text-2xl">{textos.titulo}</h2>
        {pedidos !== undefined && pedidos.length > 0 && (
          <span className={`${insigniaAcento} px-3 py-1 text-sm tabular-nums`}>
            {rellenar(textos.cantidad, { cantidad: pedidos.length })}
          </span>
        )}
      </div>
      {pedidos === undefined ? (
        <p role="status" className="text-text-muted">
          {textos.cargando}
        </p>
      ) : pedidos.length === 0 ? (
        <p className="text-text-muted">{textos.vacio}</p>
      ) : (
        <ul className="flex flex-col border-t border-ornament/50">
          {pedidos.map((pedido) => (
            <li key={pedido._id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule/70 py-3 last:border-b-0">
              <div className="min-w-0 flex-1">
                <p className="font-sans font-semibold">
                  {[`${copy.cocina.canales[pedido.canal]}${pedido.mesa == null ? "" : ` ${pedido.mesa}`}`, pedido.cliente].filter(Boolean).join(" · ")} · {formatearHora(pedido.creadoEn, zonaHoraria)}
                </p>
                <ul className="text-sm text-text-muted">
                  {pedido.items
                    .filter((item) => !item.anulado)
                    .map((item) => (
                      <li key={item._id}>
                        {item.cantidad} × {item.nombre}
                      </li>
                    ))}
                </ul>
              </div>
              <button
                type="button"
                className={botonPrincipal}
                disabled={accion.pendiente}
                onClick={() =>
                  accion.correr(
                    () => entregar({ orderId: pedido._id as Id<"orders">, estado: "entregado" }),
                    textos.hecho,
                  )
                }
              >
                {textos.entregar}
              </button>
            </li>
          ))}
        </ul>
      )}
      <Avisos error={accion.error} hecho={accion.hecho} />
    </section>
  );
}
