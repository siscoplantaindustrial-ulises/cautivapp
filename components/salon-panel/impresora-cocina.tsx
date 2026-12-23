"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import type { MensajesApi } from "@/bars";
import { botonPeligro, botonPrincipal, botonSecundario, insignia } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

/** Registers the kitchen printer bridge (hardware/puente-impresora) and picks what it prints. */
export function ImpresoraCocina({ mensajes }: { mensajes: MensajesApi }) {
  const datos = useQuery(api.impresion.dispositivos, {});
  const crear = useMutation(api.impresion.crearDispositivo);
  const actualizar = useMutation(api.impresion.actualizarDispositivo);
  const eliminar = useMutation(api.impresion.eliminarDispositivo);
  const { correr, pendiente, error, hecho } = useAccion(mensajes);
  const [secreto, setSecreto] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState<Id<"printDevices"> | null>(null);

  if (datos === undefined) return <p className="text-text-muted print:hidden">Cargando impresora…</p>;
  const { sectores, dispositivos } = datos;

  async function registrar() {
    // Everything but the bar: drinks keep going as before. The sectors can be changed below.
    const cocina = sectores.filter((s) => s.nombre !== "barra").map((s) => s._id);
    await correr(async () => {
      const r = await crear({ nombre: "Impresora de cocina", sectores: cocina });
      setSecreto(r.secreto);
    }, "Impresora registrada.");
  }

  return (
    <section className="flex flex-col gap-3 border-t-2 border-accent/40 pt-6 print:hidden">
      <div>
        <h2 className="cartel text-2xl">Impresora de cocina</h2>
        <p className="mt-1 max-w-prose text-sm text-text-muted">
          Una PC del local imprime las comandas en una impresora de red. Un plato sin sector asignado en la carta cuenta como de barra.
        </p>
      </div>
      <Avisos error={error} hecho={hecho} />
      {secreto && (
        <div className="papel flex flex-col items-start gap-2 p-4">
          <p className="font-semibold">Copiá este secreto en el config.json de la PC. No se va a volver a mostrar.</p>
          <code className="block break-all text-sm">{secreto}</code>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={botonSecundario} onClick={() => void navigator.clipboard.writeText(secreto)}>Copiar secreto</button>
            <button type="button" className={botonSecundario} onClick={() => setSecreto(null)}>Ya lo guardé</button>
          </div>
        </div>
      )}
      {dispositivos.length === 0 && (
        <button type="button" className={`${botonPrincipal} self-start`} disabled={pendiente} onClick={() => void registrar()}>
          Registrar impresora
        </button>
      )}
      {dispositivos.map((d) => (
        <article key={d._id} className="papel flex flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="flex-1">{d.nombre}</strong>
            <span className={insignia}>{d.activo ? "Activa" : "Desactivada"}</span>
            <span className="text-xs text-text-muted">
              {d.ultimoUsoEn ? "Última conexión: " + new Date(d.ultimoUsoEn).toLocaleString("es-AR") : "Sin conexiones todavía"}
            </span>
          </div>
          <fieldset className="flex flex-wrap gap-4">
            <legend className="font-semibold">Qué se imprime</legend>
            {sectores.map((s) => (
              <label key={s._id} className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={d.sectores.includes(s._id)}
                  disabled={pendiente}
                  onChange={(e) => {
                    const elegidos = e.target.checked ? [...d.sectores, s._id] : d.sectores.filter((x) => x !== s._id);
                    void correr(() => actualizar({ dispositivoId: d._id, sectores: elegidos }), "Sectores guardados.");
                  }}
                />
                {s.nombre}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={botonSecundario} disabled={pendiente} onClick={() => void correr(() => actualizar({ dispositivoId: d._id, activo: !d.activo }), "Guardado.")}>
              {d.activo ? "Desactivar" : "Activar"}
            </button>
            {confirmando === d._id ? (
              <>
                <span className="w-full font-semibold">¿Eliminar? La PC deja de imprimir y hay que volver a registrarla.</span>
                <button type="button" className={botonPeligro} disabled={pendiente} onClick={() => void correr(() => eliminar({ dispositivoId: d._id }), "Impresora eliminada.")}>Sí, eliminar</button>
                <button type="button" className={botonSecundario} onClick={() => setConfirmando(null)}>Volver</button>
              </>
            ) : (
              <button type="button" className={botonPeligro} onClick={() => setConfirmando(d._id)}>Eliminar</button>
            )}
          </div>
        </article>
      ))}
    </section>
  );
}
