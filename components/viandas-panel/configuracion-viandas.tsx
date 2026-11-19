"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import type { MensajesApi } from "@/bars";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPrincipal, campo, etiqueta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import { convertirConfig, etiquetaFranja } from "@/lib/viandas-panel/logica";

/**
 * "Horario de viandas": la única franja de retiro y la única hora de cierre de todos los
 * días (S2, S11; L20, L21). Sin configurar rige 12:00–14:00 y cierre 11:00. Se edita con
 * `settings.manage`; con otro permiso es solo lectura.
 */
export function ConfiguracionViandas({ mensajes }: { mensajes: MensajesApi }) {
  const acceso = useAcceso();
  const puedeEditar = acceso?.permisos.includes("settings.manage") ?? false;
  const config = useQuery(api.viandasMenu.configuracion, {});

  return (
    <section aria-labelledby="horario-viandas" className="flex flex-col gap-4 rounded-md border-2 border-rule bg-surface p-4 sm:p-6">
      <h2 id="horario-viandas" className="text-xl font-bold">
        Horario de viandas
      </h2>
      {config === undefined ? (
        <p role="status" className="text-text-muted">
          Cargando horario…
        </p>
      ) : puedeEditar ? (
        // Se reinicia con lo guardado: el formulario siempre parte del dato del servidor.
        <FormularioHorario key={JSON.stringify(config)} config={config} mensajes={mensajes} />
      ) : (
        <p>
          <span className="font-semibold">Retiro:</span> {etiquetaFranja(config.retiro)} · <span className="font-semibold">Cierre de pedidos:</span>{" "}
          {config.cierre}
          <span className="block text-sm text-text-muted">Solo lo puede cambiar quien administra la configuración.</span>
        </p>
      )}
    </section>
  );
}

function FormularioHorario({
  config,
  mensajes,
}: {
  config: { cierre: string; retiro: { desde: string; hasta: string } };
  mensajes: MensajesApi;
}) {
  const guardar = useMutation(api.viandasMenu.guardarConfiguracion);
  const accion = useAccion(mensajes);
  const [cierre, setCierre] = useState(config.cierre);
  const [desde, setDesde] = useState(config.retiro.desde);
  const [hasta, setHasta] = useState(config.retiro.hasta);
  const [aviso, setAviso] = useState<string | null>(null);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setAviso(null);
        const r = convertirConfig({ cierre, desde, hasta });
        if (!r.ok) {
          setAviso(r.mensaje);
          return;
        }
        await accion.correr(() => guardar(r.valor), "Horario guardado.");
      }}
    >
      <p className="text-sm text-text-muted">Vale para todos los días. Hasta que lo cambies rige retiro de 12:00 a 14:00 y cierre a las 11:00.</p>
      <div className="flex flex-wrap items-end gap-4">
        <label className={etiqueta}>
          Hora de cierre de pedidos
          <input type="time" className={campo} value={cierre} onChange={(e) => setCierre(e.target.value)} required />
        </label>
        <label className={etiqueta}>
          Retiro desde
          <input type="time" className={campo} value={desde} onChange={(e) => setDesde(e.target.value)} required />
        </label>
        <label className={etiqueta}>
          Retiro hasta
          <input type="time" className={campo} value={hasta} onChange={(e) => setHasta(e.target.value)} required />
        </label>
      </div>
      <div>
        <button type="submit" className={botonPrincipal} disabled={accion.pendiente}>
          Guardar horario
        </button>
      </div>
      <Avisos error={aviso ?? accion.error} hecho={accion.hecho} />
    </form>
  );
}
