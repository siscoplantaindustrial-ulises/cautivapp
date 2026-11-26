"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import type { MensajesApi } from "@/bars";
import { textosMesa as t } from "@/bars/la-cautiva/textos-mesa";
import { botonPrincipal, campo, etiqueta, tarjeta } from "@/components/acceso/estilos";
import { Avisos } from "@/components/acceso/use-accion";
import { Chips } from "@/components/cuenta/chips";
import { api } from "@/convex/_generated/api";
import { mensajeDeError } from "@/lib/acceso/errores";
import { nombreDePersona } from "@/lib/mesa-comensal/soy";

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
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function agregar(e: React.FormEvent) {
    e.preventDefault();
    const n = nombreDePersona(nombre);
    if (n === null) return setError(t.personas.invalido);
    setOcupado(true);
    setError(null);
    try {
      const r = await crear({ qrId, token, nombre: n });
      if (soy === null) elegirSoy(r.id);
      setNombre("");
    } catch (err) {
      setError(mensajeDeError(err, erroresApi));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section aria-label={t.personas.titulo} className={`${tarjeta} flex flex-col gap-4`}>
      <h2 className="cartel text-2xl">{t.personas.titulo}</h2>
      {personas.length === 0 && <p className="text-text-muted">{t.personas.ayuda}</p>}
      {personas.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="font-semibold">{t.personas.soyTitulo}</span>
          <Chips
            etiqueta={t.personas.soyTitulo}
            opciones={personas.map((p) => ({ id: p.id, texto: t.personas.soy(p.nombre) }))}
            elegidas={soy === null ? [] : [soy]}
            alElegir={(id) => elegirSoy(id === soy ? null : id)}
          />
          <p className="text-sm text-text-muted">{t.personas.soyAyuda}</p>
        </div>
      )}
      <form onSubmit={agregar} className="flex flex-col gap-3">
        <label className={etiqueta}>
          {soy === null ? t.personas.nuevoPrimero : t.personas.nuevoOtro}
          <input
            type="text"
            maxLength={30}
            autoComplete="off"
            className={`${campo} min-h-12`}
            placeholder={t.personas.ejemplo}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
          />
        </label>
        <button type="submit" className={`${botonPrincipal} min-h-12 w-full sm:w-auto sm:self-start`} disabled={ocupado || nombre.trim() === ""}>
          {ocupado ? t.personas.agregando : t.personas.agregar}
        </button>
        <Avisos error={error} hecho={null} />
      </form>
    </section>
  );
}
