"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import type { MensajesApi } from "@/bars";
import { botonPeligro, botonPrincipal, botonSecundario } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { Menu } from "@/components/panel/menu";
import { botonTexto, EncabezadoSeccion, Estado, Fichas, Ventana } from "@/components/panel/piezas";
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

  if (datos === undefined) return <p className="text-text-muted">Cargando impresora…</p>;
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
    <section className="flex flex-col gap-3">
      <EncabezadoSeccion titulo="Impresora de cocina">
        {dispositivos.length === 0 && (
          <button type="button" className={botonTexto} disabled={pendiente} onClick={() => void registrar()}>
            Registrar impresora
          </button>
        )}
      </EncabezadoSeccion>
      <p className="text-sm text-text-muted">Un plato sin sector asignado en la carta cuenta como de barra.</p>
      <Avisos error={confirmando ? null : error} hecho={hecho} />
      {secreto && (
        <div className="flex flex-col items-start gap-2 rounded-xl border border-accent p-4">
          <p className="font-semibold">Copiá este secreto en el config.json de la PC. No se va a volver a mostrar.</p>
          <code className="block break-all text-sm">{secreto}</code>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={botonPrincipal} onClick={() => void navigator.clipboard.writeText(secreto)}>Copiar secreto</button>
            <button type="button" className={botonSecundario} onClick={() => setSecreto(null)}>Ya lo guardé</button>
          </div>
        </div>
      )}
      {dispositivos.map((d) => (
        <article key={d._id} className="flex flex-col gap-3 border-b border-rule pb-4">
          <div className="flex items-center gap-3">
            <div className="mr-auto min-w-0">
              <strong className="block [overflow-wrap:anywhere]">{d.nombre}</strong>
              <span className="text-sm text-text-muted">
                {d.ultimoUsoEn ? "Última conexión: " + new Date(d.ultimoUsoEn).toLocaleString("es-AR") : "Sin conexiones todavía"}
              </span>
            </div>
            <Estado tono={d.activo ? "bien" : "apagado"}>{d.activo ? "Activa" : "Desactivada"}</Estado>
            <Menu
              etiqueta={`Opciones de ${d.nombre}`}
              claseBoton={botonTexto}
              deshabilitado={pendiente}
              opciones={[
                { texto: d.activo ? "Desactivar" : "Activar", alElegir: () => void correr(() => actualizar({ dispositivoId: d._id, activo: !d.activo }), "Guardado.") },
                { texto: "Eliminar", peligro: true, alElegir: () => setConfirmando(d._id) },
              ]}
            >
              ⋯
            </Menu>
          </div>
          <Fichas
            leyenda="Qué se imprime"
            opciones={sectores.map((s) => ({ valor: s._id, texto: s.nombre }))}
            elegidas={d.sectores}
            onAlternar={(id) => {
              if (pendiente) return;
              const elegidos = d.sectores.includes(id) ? d.sectores.filter((x) => x !== id) : [...d.sectores, id];
              void correr(() => actualizar({ dispositivoId: d._id, sectores: elegidos }), "Sectores guardados.");
            }}
          />
        </article>
      ))}
      {confirmando && (
        <Ventana titulo="Eliminar impresora" alCerrar={() => !pendiente && setConfirmando(null)}>
          <p>¿Eliminar? La PC deja de imprimir y hay que volver a registrarla.</p>
          <Avisos error={error} hecho={null} />
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={botonSecundario} disabled={pendiente} onClick={() => setConfirmando(null)}>Volver</button>
            <button
              type="button"
              className={botonPeligro}
              disabled={pendiente}
              onClick={async () => {
                if (await correr(() => eliminar({ dispositivoId: confirmando }), "Impresora eliminada.")) setConfirmando(null);
              }}
            >
              Sí, eliminar
            </button>
          </div>
        </Ventana>
      )}
    </section>
  );
}
