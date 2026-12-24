"use client";

import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import type { BarCopy, MensajesApi } from "@/bars";
import { botonPrincipal, campo, etiqueta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { EncabezadoSeccion } from "@/components/panel/piezas";
import { api } from "@/convex/_generated/api";
import { convertirConfig, formDeConfig, type ConfigReservas, type FormConfig } from "@/lib/reservas-panel/configuracion";

type Textos = BarCopy["reservasPanel"];

/** S2 (L14): pantalla mínima de la ventana nocturna (desde/hasta), las mesas por noche y los ajustes. */
export function ConfiguracionReservas({ t, mensajes }: { t: Textos; mensajes: MensajesApi }) {
  const config = useQuery(api.reservasPanel.configuracion, {});
  if (config === undefined) {
    return (
      <p role="status" className="text-text-muted">
        {t.cargando}
      </p>
    );
  }
  return <Formulario inicial={config} t={t} mensajes={mensajes} />;
}

function Formulario({ inicial, t, mensajes }: { inicial: ConfigReservas; t: Textos; mensajes: MensajesApi }) {
  const guardar = useMutation(api.reservasPanel.guardarConfiguracion);
  const accion = useAccion(mensajes);
  const [form, setForm] = useState<FormConfig>(() => formDeConfig(inicial));
  const [local, setLocal] = useState<string | null>(null);
  const cambiar = (parte: Partial<FormConfig>) => setForm((f) => ({ ...f, ...parte }));

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const r = convertirConfig(form);
    if (!r.ok) {
      setLocal(r.mensaje);
      return;
    }
    setLocal(null);
    await accion.correr(() => guardar(r.valor), t.config.guardada);
  }

  return (
    <form onSubmit={enviar} className="flex max-w-xl flex-col gap-6 pb-28" aria-label={t.config.titulo}>
      <section className="flex flex-col gap-3">
        <EncabezadoSeccion titulo={t.config.horario.titulo} />
        <div className="grid grid-cols-2 gap-3">
          <label className={etiqueta}>
            {t.config.horario.desde}
            <input type="time" step={60} className={`${campo} tabular-nums`} value={form.desde} onChange={(e) => cambiar({ desde: e.target.value })} />
          </label>
          <label className={etiqueta}>
            {t.config.horario.hasta}
            <input type="time" step={60} className={`${campo} tabular-nums`} value={form.hasta} onChange={(e) => cambiar({ hasta: e.target.value })} />
          </label>
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <EncabezadoSeccion titulo={t.config.cupo.titulo} />
        <label className={etiqueta}>
          {t.config.cupo.mesas}
          <input className={campo} inputMode="numeric" value={form.mesas} onChange={(e) => cambiar({ mesas: e.target.value })} />
        </label>
        <label className={etiqueta}>
          {t.config.cupo.personasPorMesa}
          <input className={campo} inputMode="numeric" value={form.personasPorMesa} onChange={(e) => cambiar({ personasPorMesa: e.target.value })} />
          <span className="text-xs font-normal">{t.config.cupo.personasPorMesaAyuda}</span>
        </label>
      </section>
      <section className="flex flex-col gap-3">
        <EncabezadoSeccion titulo={t.config.ajustes.titulo} />
        <label className={etiqueta}>
          {t.config.ajustes.toleranciaMin}
          <input className={campo} inputMode="numeric" value={form.toleranciaMin} onChange={(e) => cambiar({ toleranciaMin: e.target.value })} />
        </label>
        <label className={etiqueta}>
          {t.config.ajustes.ventanaDias}
          <input className={campo} inputMode="numeric" value={form.ventanaDias} onChange={(e) => cambiar({ ventanaDias: e.target.value })} />
        </label>
        <label className={etiqueta}>
          {t.config.ajustes.limitePorTelefono}
          <input className={campo} inputMode="numeric" value={form.limitePorTelefono} onChange={(e) => cambiar({ limitePorTelefono: e.target.value })} />
        </label>
      </section>
      {/* Guardar y su resultado siempre a la vista. Va fijo porque `main` recorta y ahí `sticky` no pega. */}
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 flex flex-col gap-2 border-t border-rule bg-bg px-4 py-3 md:bottom-0 md:left-60 md:px-10">
        <Avisos error={local ?? accion.error} hecho={accion.hecho} />
        <button type="submit" className={`${botonPrincipal} max-w-xl`} disabled={accion.pendiente}>
          {t.config.guardar}
        </button>
      </div>
    </form>
  );
}
