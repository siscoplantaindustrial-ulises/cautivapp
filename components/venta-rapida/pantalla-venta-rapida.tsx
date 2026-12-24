"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import type { MensajesApi } from "@/bars";
import { categoriasVentaRapida, textosVentaRapida as t } from "@/bars/la-cautiva/textos-venta-rapida";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { EncabezadoPanel, pantallaPanel } from "@/components/panel/piezas";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { formatearHora } from "@/lib/listos/hora";
import { formatearPesos } from "@/lib/carta/dinero";
import { anuncioSuma, cantidadesPorProducto, rellenar, soloCategorias, textoItems } from "@/lib/venta-rapida/resumen";
import { cerrarYMostrar } from "@/lib/venta-rapida/listado";
import { type Cierre, vistaPantalla } from "@/lib/venta-rapida/vista";
import { DetalleTurno } from "./detalle-turno";
import { DialogoCierre } from "./dialogo-cierre";
import { EstadoSinTurno } from "./estado-sin-turno";
import { GrillaCarta } from "./grilla-carta";
import { PestanasVentaRapida } from "./pestanas";
import { TicketVivo } from "./ticket-vivo";

/**
 * `/panel/venta-rapida` (venta-rapida S1-S3 S7 S9): contador de la barra. Todo sale de `actual` y `carta`
 * en vivo: si otro dispositivo cierra la venta, la pantalla vuelve a "Abrir". Cerrar (S4): diálogo de confirmación → `cerrar` →
 * listado final cargado con `detalle` (horario de cierre real) con Imprimir / CSV / PDF; "Volver" deja la venta en "Abrir".
 */
export function PantallaVentaRapida({
  zonaHoraria,
  mensajes,
  nombreBar,
}: {
  zonaHoraria: string;
  mensajes: MensajesApi;
  nombreBar: string;
}) {
  const turno = useQuery(api.ventaRapida.actual, {});
  const carta = useQuery(api.ventaRapida.carta, {});
  const atajos = useQuery(api.ventaRapida.atajos, {});
  const abrir = useMutation(api.ventaRapida.abrir);
  const agregar = useMutation(api.ventaRapida.agregar);
  const agregarAtajo = useMutation(api.ventaRapida.agregarAtajo);
  const quitar = useMutation(api.ventaRapida.quitar);
  const quitarAtajo = useMutation(api.ventaRapida.quitarAtajo);
  const deshacer = useMutation(api.ventaRapida.deshacer);
  const cerrar = useMutation(api.ventaRapida.cerrar);
  const accion = useAccion(mensajes);
  const [categoriaId, setCategoriaId] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  /** Cierre confirmado: manda sobre `actual` (ya null) hasta Volver; ver `vistaPantalla`. */
  const [cierre, setCierre] = useState<Cierre>(null);

  const sumar = (p: { _id: string; nombre: string; precio: number; atajo?: true }) => {
    if (!turno) return;
    const aviso = anuncioSuma(t.anuncios, t.items, p, turno);
    const llamar = () => (p.atajo ? agregarAtajo({ atajoId: p._id as Id<"ventaRapidaAtajos"> }) : agregar({ productId: p._id as Id<"products"> }));
    void accion.correr(llamar, "").then((ok) => ok && setAnuncio(aviso));
  };

  const confirmarCierre = (resumen: string) => {
    setConfirmando(false);
    setCierre({ fase: "cerrando" });
    void accion
      .correr(() => cerrarYMostrar(() => cerrar({}), (turnoId) => setCierre({ fase: "cerrado", turnoId })), "")
      .then((ok) => {
        if (ok) setAnuncio(resumen);
        else setCierre(null);
      });
  };

  const vista = vistaPantalla({ cierre, turno, carta });
  const cartaVisible = carta ? soloCategorias(carta, categoriasVentaRapida) : [];

  return (
    <div className={pantallaPanel}>
      <EncabezadoPanel titulo={t.titulo} nota={cierre === null && turno ? rellenar(t.desde, { hora: formatearHora(turno.abiertoEn, zonaHoraria) }) : undefined} />
      <PestanasVentaRapida activa="vender" t={t} />
      <Avisos error={accion.error} hecho={null} />
      {vista === "cerrando" ? (
        <p role="status" className="text-text-muted">
          {t.listado.cerrando}
        </p>
      ) : vista === "listado" && cierre?.fase === "cerrado" ? (
        <DetalleTurno
          turnoId={cierre.turnoId}
          zonaHoraria={zonaHoraria}
          nombreBar={nombreBar}
          etiquetaVolver={t.exportar.volver}
          onVolver={() => setCierre(null)}
          titulo={t.listado.titulo}
        />
      ) : vista === "cargando" || turno === undefined || carta === undefined || atajos === undefined ? (
        <p role="status" className="text-text-muted">
          {t.cargando}
        </p>
      ) : vista === "abrir" || turno === null ? (
        <EstadoSinTurno
          t={t.sinTurno}
          abriendo={accion.pendiente}
          onAbrir={() => void accion.correr(() => abrir({}), "").then((ok) => ok && setAnuncio(t.anuncios.abierta))}
        />
      ) : (
        <>
          {/* El padding deja "Cerrar" por encima del resumen fijo. */}
          <div className="grid items-start gap-6 pb-16 xl:grid-cols-[minmax(0,1fr)_22rem] xl:pb-0">
            <GrillaCarta
              carta={cartaVisible}
              atajos={atajos.filter((a) => a.activo)}
              cantidades={cantidadesPorProducto(turno.lineas)}
              categoriaId={categoriaId}
              onCategoria={(id) => {
                setCategoriaId(id);
                setAnuncio(rellenar(t.anuncios.categoria, { nombre: cartaVisible.find((c) => c.categoryId === id)?.nombre ?? t.filtros.todo }));
              }}
              onAgregar={sumar}
              t={t}
            />
            <TicketVivo
              turno={turno}
              t={t}
              onAgregar={sumar}
              onQuitar={(clave) => {
                const l = turno.lineas.find((x) => (x.productId ?? x.atajoId) === clave);
                void accion
                  .correr(() => (l?.atajoId === undefined ? quitar({ productId: clave as Id<"products"> }) : quitarAtajo({ atajoId: clave as Id<"ventaRapidaAtajos"> })), "")
                  .then((ok) => ok && l && setAnuncio(rellenar(t.anuncios.resta, { nombre: l.nombre })));
              }}
              onDeshacer={() => void accion.correr(() => deshacer({}), "").then((ok) => ok && setAnuncio(t.anuncios.deshacer))}
              onCerrar={() => setConfirmando(true)}
            />
          </div>
          <ResumenFijo total={turno.total} items={turno.cantidadItems} />
          <DialogoCierre
            abierto={confirmando}
            cerrando={accion.pendiente}
            datos={{ ...turno, cerradoEn: null, cerradoPor: null }}
            zonaHoraria={zonaHoraria}
            t={t}
            onCancelar={() => setConfirmando(false)}
            onConfirmar={() =>
              confirmarCierre(rellenar(t.anuncios.cerrada, { total: formatearPesos(turno.total), items: textoItems(turno.cantidadItems, t.items) }))
            }
          />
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
    <div className="fixed inset-x-3 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 flex items-center justify-between gap-3 rounded-xl border border-rule bg-bg px-4 py-2 shadow-lg print:hidden md:bottom-3 md:left-[16rem] xl:hidden">
      <div className="flex flex-col leading-tight">
        <span className="cartel text-2xl tabular-nums">{formatearPesos(total)}</span>
        <span className="text-sm text-text-muted tabular-nums">{textoItems(items, t.items)}</span>
      </div>
      <a href="#ticket-vivo" className="inline-flex min-h-11 items-center rounded-xl border border-rule px-4 font-semibold">
        {t.ticket.verTicket}
      </a>
    </div>
  );
}
