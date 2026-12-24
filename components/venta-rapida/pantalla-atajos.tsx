"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import type { MensajesApi } from "@/bars";
import { textosVentaRapida as t } from "@/bars/la-cautiva/textos-venta-rapida";
import { botonPrincipal } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { EncabezadoPanel, pantallaPanel } from "@/components/panel/piezas";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { leerAtajo } from "@/lib/venta-rapida/atajos";
import { GestionAtajos } from "./gestion-atajos";
import { PestanasVentaRapida } from "./pestanas";

/** `/panel/venta-rapida/atajos` (S12): administra los atajos; funciona con o sin venta abierta. */
export function PantallaAtajos({ mensajes }: { mensajes: MensajesApi }) {
  const atajos = useQuery(api.ventaRapida.atajos, {});
  const crear = useMutation(api.ventaRapida.crearAtajo);
  const editar = useMutation(api.ventaRapida.editarAtajo);
  const eliminar = useMutation(api.ventaRapida.eliminarAtajo);
  const accion = useAccion(mensajes);
  /** Id del atajo abierto en el panel lateral, o "nuevo". */
  const [abierto, setAbierto] = useState<string | null>(null);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  /** De qué panel salió la última acción: su error se ve ahí, o en la pantalla si ya no está abierto. */
  const [origen, setOrigen] = useState<string | null>(null);
  const [errorForm, setErrorForm] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState("");
  const g = t.gestionAtajos;

  // Si otra persona lo eliminó, el panel ya no está.
  const visible = abierto === "nuevo" || atajos?.some((a) => a._id === abierto) ? abierto : null;

  const abrir = (id: string | null) => {
    // Un error que ya se vio en el panel no reaparece en la pantalla al cerrarlo.
    if (accion.error && visible !== null && visible === origen) setOrigen(null);
    setAbierto(id);
    setEliminandoId(null);
    setErrorForm(null);
    setAnuncio("");
  };

  const correr = (desde: string, mutacion: () => Promise<unknown>) => {
    setOrigen(desde);
    setErrorForm(null);
    setAnuncio("");
    return accion.correr(mutacion, "");
  };

  /** Cierra solo si sigue abierto el mismo: mientras guardaba se pudo haber abierto otro. */
  const cerrarSi = (id: string) => setAbierto((actual) => (actual === id ? null : actual));

  const guardar = async (id: string | null, nombre: string, precio: string) => {
    const lectura = leerAtajo(nombre, precio);
    if (!lectura.ok) {
      setOrigen(null);
      setErrorForm(lectura.campo === "nombre" ? g.errorNombre : g.errorPrecio);
      return;
    }
    const { nombre: n, precio: p } = lectura;
    const desde = id ?? "nuevo";
    const ok = await correr(desde, () =>
      id === null ? crear({ nombre: n, precio: p }) : editar({ atajoId: id as Id<"ventaRapidaAtajos">, nombre: n, precio: p }),
    );
    if (ok) {
      cerrarSi(desde);
      setAnuncio(id === null ? g.creado : g.guardado);
    }
  };

  return (
    <div className={pantallaPanel}>
      <EncabezadoPanel titulo={g.titulo}>
        {atajos !== undefined && (
          <button type="button" className={`${botonPrincipal} w-full sm:w-auto`} onClick={() => abrir("nuevo")}>
            {g.nuevo}
          </button>
        )}
      </EncabezadoPanel>
      <PestanasVentaRapida activa="atajos" t={t} />
      <Avisos error={visible !== origen && origen !== null ? accion.error : null} hecho={null} />
      {atajos === undefined ? (
        <p role="status" className="text-text-muted">
          {g.cargando}
        </p>
      ) : (
        <GestionAtajos
          atajos={atajos}
          abierto={visible}
          confirmandoEliminarId={eliminandoId}
          error={errorForm ?? (visible === origen ? accion.error : null)}
          aviso={anuncio}
          pendiente={accion.pendiente}
          t={t}
          onAbrir={abrir}
          onCrear={(n, p) => void guardar(null, n, p)}
          onGuardar={(id, n, p) => void guardar(id, n, p)}
          onEditar={(id, cambios) =>
            void correr(id, () => editar({ atajoId: id as Id<"ventaRapidaAtajos">, ...cambios })).then(
              (ok) => ok && setAnuncio(cambios.activo ? g.activado : g.desactivado),
            )
          }
          onConfirmarEliminar={setEliminandoId}
          onEliminar={(id) =>
            void correr(id, () => eliminar({ atajoId: id as Id<"ventaRapidaAtajos"> })).then((ok) => {
              if (ok) {
                cerrarSi(id);
                setEliminandoId(null);
                setAnuncio(g.eliminado);
              }
            })
          }
        />
      )}
      <div role="status" aria-live="polite" className="sr-only">
        {visible === null ? anuncio : ""}
      </div>
    </div>
  );
}
