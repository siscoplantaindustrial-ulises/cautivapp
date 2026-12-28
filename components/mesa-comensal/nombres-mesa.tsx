"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import type { MensajesApi } from "@/bars";
import { textosMesa as t } from "@/bars/la-cautiva/textos-mesa";
import { botonSecundario, campo, etiqueta } from "@/components/acceso/estilos";
import { Avisos } from "@/components/acceso/use-accion";
import { Chips } from "@/components/cuenta/chips";
import { api } from "@/convex/_generated/api";
import { mensajeDeError } from "@/lib/acceso/errores";
import { NOMBRE_MAX } from "@/convex/_lib/personas";
import { largoVisible } from "@/convex/_lib/texto";

type Persona = { id: string; nombre: string };

/**
 * pago-por-items T4 (S2): the diner puts a name on the table and says «Soy …». The first name added from this phone while
 * «Soy» is empty becomes «Soy» (it is the diner's own); later ones are for other people. «Soy» is only a local shortcut.
 */
export function NombresMesa({
  qrId,
  token,
  personas,
  soy,
  elegirSoy,
  erroresApi,
}: {
  qrId: string;
  token: string;
  personas: readonly Persona[];
  soy: string | null;
  elegirSoy: (id: string | null) => void;
  erroresApi: MensajesApi;
}) {
  const crear = useMutation(api.personas.crearComensal);
  const [nombre, setNombre] = useState("");
  // With somebody on the table the form is one tap away; without names it is the first thing to do.
  const [agregando, setAgregando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function agregar(e: React.FormEvent) {
    e.preventDefault();
    const n = nombre.trim();
    if (n === "" || largoVisible(n) > NOMBRE_MAX) return setError(t.personas.invalido);
    setOcupado(true);
    setError(null);
    try {
      const r = await crear({ qrId, token, nombre: n });
      if (soy === null) elegirSoy(r.id);
      setNombre("");
      setAgregando(false);
    } catch (err) {
      setError(mensajeDeError(err, erroresApi));
    } finally {
      setOcupado(false);
    }
  }

  const largo = largoVisible(nombre.trim());
  return (
    <section aria-label={t.personas.titulo} className="flex flex-col gap-3">
      {personas.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="font-semibold">{t.personas.soyTitulo}</span>
          <Chips
            etiqueta={t.personas.soyTitulo}
            opciones={personas.map((p) => ({ id: p.id, texto: p.nombre }))}
            elegidas={soy === null ? [] : [soy]}
            alElegir={(id) => elegirSoy(id === soy ? null : id)}
          />
        </div>
      )}
      {personas.length > 0 && !agregando ? (
        <button type="button" className="min-h-11 self-start font-semibold text-primary underline-offset-4 hover:underline" onClick={() => setAgregando(true)}>
          {t.personas.agregarOtra}
        </button>
      ) : (
        <form onSubmit={agregar} className="flex flex-col gap-2">
          <label htmlFor="nombre-mesa" className={etiqueta}>
            {personas.length === 0 ? t.personas.nuevoPrimero : t.personas.nuevoOtro}
          </label>
          <div className="flex gap-2">
            <input
              id="nombre-mesa"
              type="text"
              autoComplete="off"
              autoFocus={agregando}
              className={`${campo} min-w-0`}
              placeholder={t.personas.ejemplo}
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              aria-describedby="nombre-mesa-contador"
            />
            <button type="submit" className={`${botonSecundario} shrink-0 px-4!`} disabled={ocupado || nombre.trim() === "" || largo > NOMBRE_MAX}>
              {ocupado ? t.personas.agregando : t.personas.agregar}
            </button>
          </div>
          <span id="nombre-mesa-contador" className={`text-sm tabular-nums ${largo > NOMBRE_MAX ? "text-danger" : "text-text-muted"}`} aria-live="polite">
            {largo > NOMBRE_MAX - 10 ? `${largo}/${NOMBRE_MAX}` : ""}
          </span>
          <Avisos error={error} hecho={null} />
        </form>
      )}
    </section>
  );
}
