"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import type { MensajesApi } from "@/bars";
import { textosVentaRapida as t } from "@/bars/la-cautiva/textos-venta-rapida";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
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
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [errorForm, setErrorForm] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState("");
  const g = t.gestionAtajos;

  const guardar = async (id: Id<"ventaRapidaAtajos"> | null, nombre: string, precio: string): Promise<boolean> => {
    const lectura = leerAtajo(nombre, precio);
    if (!lectura.ok) {
      setErrorForm(lectura.campo === "nombre" ? g.errorNombre : g.errorPrecio);
      return false;
    }
    setErrorForm(null);
    const { nombre: n, precio: p } = lectura;
    const ok = await accion.correr(() => (id === null ? crear({ nombre: n, precio: p }) : editar({ atajoId: id, nombre: n, precio: p })), "");
    if (ok) {
      setAnuncio(id === null ? g.creado : g.guardado);
      if (id !== null) setEditandoId(null);
    }
    return ok;
  };

  return (
    <div className="flex flex-col gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="cartel text-4xl">{g.titulo}</h1>
        <PestanasVentaRapida activa="atajos" t={t} />
      </div>
      <Avisos error={accion.error} hecho={null} />
      {atajos === undefined ? (
        <p role="status" className="text-text-muted">
          {g.cargando}
        </p>
      ) : (
        <GestionAtajos
          atajos={atajos}
          editandoId={editandoId}
          error={errorForm}
          pendiente={accion.pendiente}
          t={t}
          onCrear={(n, p) => guardar(null, n, p)}
          onGuardar={(id, n, p) => guardar(id as Id<"ventaRapidaAtajos">, n, p)}
          onEditandoId={setEditandoId}
          confirmandoEliminarId={eliminandoId}
          onConfirmarEliminar={setEliminandoId}
          onEliminar={(id) =>
            void accion.correr(() => eliminar({ atajoId: id as Id<"ventaRapidaAtajos"> }), "").then((ok) => {
              if (ok) {
                setEliminandoId(null);
                setAnuncio(g.eliminado);
              }
            })
          }
          onEditar={(id, cambios) =>
            void accion
              .correr(() => editar({ atajoId: id as Id<"ventaRapidaAtajos">, ...cambios }), "")
              .then((ok) => ok && setAnuncio(cambios.activo ? g.activado : g.desactivado))
          }
        />
      )}
      <div role="status" aria-live="polite" className="sr-only">
        {anuncio}
      </div>
    </div>
  );
}
