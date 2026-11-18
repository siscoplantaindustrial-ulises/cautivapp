"use client";

import { useMutation, useQuery } from "convex/react";
import type { BarCopy } from "@/bars";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPrincipal, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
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
  const pedidos = useQuery(api.cocina.listosParaEntregar);
  const entregar = useMutation(api.orders.atenderPedido);
  const accion = useAccion(copy.erroresApi);

  return (
    <section className={`${tarjeta} flex flex-col gap-3`}>
      <div className="flex items-center gap-3">
        <h2 className="text-xl font-bold">{textos.titulo}</h2>
        {pedidos !== undefined && pedidos.length > 0 && (
          <span className="rounded-md border border-rule px-2 py-1 text-sm font-semibold">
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
        <ul className="flex flex-col border-t border-rule">
          {pedidos.map((pedido) => (
            <li key={pedido._id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule py-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {copy.cocina.canales[pedido.canal]} · {formatearHora(pedido.creadoEn, zonaHoraria)}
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
