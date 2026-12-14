"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import type { MensajesApi } from "@/bars";
import { textosVentaRapida as t } from "@/bars/la-cautiva/textos-venta-rapida";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { formatearHora } from "@/lib/listos/hora";
import { formatearPesos } from "@/lib/carta/dinero";
import { anuncioSuma, cantidadesPorProducto, rellenar, textoItems } from "@/lib/venta-rapida/resumen";
import { EstadoSinTurno } from "./estado-sin-turno";
import { GrillaCarta } from "./grilla-carta";
import { TicketVivo } from "./ticket-vivo";

/**
 * `/panel/venta-rapida` (venta-rapida S1-S3 S7 S9): contador de la barra. Todo sale de `actual` y `carta`
 * en vivo: si otro dispositivo cierra la venta, la pantalla vuelve a "Abrir". `alCerrar` es el enganche
 * del diálogo de cierre (T4); sin él, "Cerrar" no hace nada todavía.
 */
export function PantallaVentaRapida({
  zonaHoraria,
  mensajes,
  alCerrar,
}: {
  zonaHoraria: string;
  mensajes: MensajesApi;
  alCerrar?: () => void;
}) {
  const turno = useQuery(api.ventaRapida.actual, {});
  const carta = useQuery(api.ventaRapida.carta, {});
  const abrir = useMutation(api.ventaRapida.abrir);
  const agregar = useMutation(api.ventaRapida.agregar);
  const quitar = useMutation(api.ventaRapida.quitar);
  const deshacer = useMutation(api.ventaRapida.deshacer);
  const accion = useAccion(mensajes);
  const [categoriaId, setCategoriaId] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState("");

  const sumar = (p: { _id: string; nombre: string; precio: number }) => {
    if (!turno) return;
    const aviso = anuncioSuma(t.anuncios, t.items, p, turno);
    void accion.correr(() => agregar({ productId: p._id as Id<"products"> }), "").then((ok) => ok && setAnuncio(aviso));
  };

  return (
    <div className="flex flex-col gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="cartel text-4xl">{t.titulo}</h1>
        {turno && <span className="text-text-muted">{rellenar(t.desde, { hora: formatearHora(turno.abiertoEn, zonaHoraria) })}</span>}
      </div>
      <Avisos error={accion.error} hecho={null} />
      {turno === undefined || carta === undefined ? (
        <p role="status" className="text-text-muted">
          {t.cargando}
        </p>
      ) : turno === null ? (
        <EstadoSinTurno
          t={t.sinTurno}
          abriendo={accion.pendiente}
          onAbrir={() => void accion.correr(() => abrir({}), "").then((ok) => ok && setAnuncio(t.anuncios.abierta))}
        />
      ) : (
        <>
          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
            <GrillaCarta
              carta={carta}
              cantidades={cantidadesPorProducto(turno.lineas)}
              categoriaId={categoriaId}
              onCategoria={(id) => {
                setCategoriaId(id);
                setAnuncio(rellenar(t.anuncios.categoria, { nombre: carta.find((c) => c.categoryId === id)?.nombre ?? t.filtros.todo }));
              }}
              onAgregar={sumar}
              t={t}
            />
            <TicketVivo
              turno={turno}
              t={t}
              onAgregar={sumar}
              onQuitar={(productId) => {
                const l = turno.lineas.find((x) => x.productId === productId);
                void accion
                  .correr(() => quitar({ productId: productId as Id<"products"> }), "")
                  .then((ok) => ok && l && setAnuncio(rellenar(t.anuncios.resta, { nombre: l.nombre })));
              }}
              onDeshacer={() => void accion.correr(() => deshacer({}), "").then((ok) => ok && setAnuncio(t.anuncios.deshacer))}
              onCerrar={() => alCerrar?.()}
            />
          </div>
          <ResumenFijo total={turno.total} items={turno.cantidadItems} />
        </>
      )}
      <div role="status" aria-live="polite" className="sr-only">
        {anuncio}
      </div>
    </div>
  );
}

/** Celular y tablet: el ticket queda abajo de la grilla; este resumen fijo mantiene el total a la vista. */
function ResumenFijo({ total, items }: { total: number; items: number }) {
  return (
    <div className="papel fixed inset-x-3 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 flex items-center justify-between gap-3 rounded-xl px-4 py-2 md:bottom-3 md:left-[16rem] xl:hidden">
      <div className="flex flex-col leading-tight">
        <span className="cartel text-2xl tabular-nums">{formatearPesos(total)}</span>
        <span className="text-sm text-text-muted tabular-nums">{textoItems(items, t.items)}</span>
      </div>
      <a href="#ticket-vivo" className="inline-flex min-h-11 items-center rounded-xl border border-rule bg-surface px-4 font-semibold">
        {t.ticket.verTicket}
      </a>
    </div>
  );
}
