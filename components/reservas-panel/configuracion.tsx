"use client";

import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import type { BarCopy, MensajesApi } from "@/bars";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import {
  agregarFranja,
  cambiarFranja,
  convertirConfig,
  formDeConfig,
  quitarFranja,
  type ConfigReservas,
  type FormConfig,
} from "@/lib/reservas-panel/configuracion";

type Textos = BarCopy["reservasPanel"];

/** S2: pantalla mínima de franjas por día de la semana, cupo en personas y ajustes. */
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
    <form onSubmit={enviar} className="flex flex-col gap-4" aria-label={t.config.titulo}>
      <h2 className="text-2xl font-bold">{t.config.titulo}</h2>
      <p className="text-sm text-text-muted">{t.config.intro}</p>
      <div className="flex flex-col gap-3">
        {form.dias.map((d) => (
          <fieldset key={d.dia} className={`${tarjeta} flex min-w-0 flex-col gap-3`}>
            <legend className="cartel px-1 text-xl">{t.config.dias[d.dia]}</legend>
            {d.franjas.length === 0 && <p className="text-sm text-text-muted">{t.config.sinFranjas}</p>}
            {d.franjas.map((fr, i) => (
              <div key={i} className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
                <label className={etiqueta}>
                  {t.config.hora}
                  <input
                    className={campo}
                    inputMode="numeric"
                    placeholder={t.config.horaEjemplo}
                    maxLength={5}
                    value={fr.hora}
                    onChange={(e) => setForm((f) => cambiarFranja(f, d.dia, i, { hora: e.target.value }))}
                  />
                </label>
                <label className={etiqueta}>
                  {t.config.cupo}
                  <input
                    className={campo}
                    inputMode="numeric"
                    value={fr.cupo}
                    onChange={(e) => setForm((f) => cambiarFranja(f, d.dia, i, { cupo: e.target.value }))}
                  />
                </label>
                <button
                  type="button"
                  className={`${botonPeligro} col-span-2 sm:col-span-1`}
                  aria-label={`${t.config.quitar} ${t.config.dias[d.dia]} ${fr.hora}`}
                  onClick={() => setForm((f) => quitarFranja(f, d.dia, i))}
                >
                  {t.config.quitar}
                </button>
              </div>
            ))}
            <div>
              <button type="button" className={botonSecundario} onClick={() => setForm((f) => agregarFranja(f, d.dia))}>
                {t.config.agregar}
              </button>
            </div>
          </fieldset>
        ))}
      </div>
      <fieldset className={`${tarjeta} flex flex-col gap-3`}>
        <legend className="cartel px-1 text-xl">{t.config.ajustes.titulo}</legend>
        <label className={etiqueta}>
          {t.config.ajustes.toleranciaMin}
          <input className={campo} inputMode="numeric" value={form.toleranciaMin} onChange={(e) => setForm({ ...form, toleranciaMin: e.target.value })} />
        </label>
        <label className={etiqueta}>
          {t.config.ajustes.ventanaDias}
          <input className={campo} inputMode="numeric" value={form.ventanaDias} onChange={(e) => setForm({ ...form, ventanaDias: e.target.value })} />
        </label>
        <label className={etiqueta}>
          {t.config.ajustes.limitePorTelefono}
          <input
            className={campo}
            inputMode="numeric"
            value={form.limitePorTelefono}
            onChange={(e) => setForm({ ...form, limitePorTelefono: e.target.value })}
          />
        </label>
      </fieldset>
      <Avisos error={local ?? accion.error} hecho={accion.hecho} />
      <button type="submit" className={botonPrincipal} disabled={accion.pendiente}>
        {t.config.guardar}
      </button>
    </form>
  );
}
