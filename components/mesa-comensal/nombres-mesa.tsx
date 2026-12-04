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
  incrustada = false,
}: {
  qrId: string;
  token: string;
  personas: readonly Persona[];
  soy: string | null;
  elegirSoy: (id: string | null) => void;
  erroresApi: MensajesApi;
  /** Inside another card (the «Pedidos» section): no card of its own and a smaller title. */
  incrustada?: boolean;
}) {
  const crear = useMutation(api.personas.crearComensal);
  const [nombre, setNombre] = useState("");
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
    } catch (err) {
      setError(mensajeDeError(err, erroresApi));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section aria-label={t.personas.titulo} className={`${incrustada ? "border-b border-dashed border-rule pb-4" : tarjeta} flex flex-col gap-4`}>
      {incrustada ? <h3 className="cartel text-xl">{t.personas.titulo}</h3> : <h2 className="cartel text-2xl">{t.personas.titulo}</h2>}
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
            autoComplete="off"
            className={`${campo} min-h-12`}
            placeholder={t.personas.ejemplo}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            aria-describedby="nombre-mesa-contador"
          />
          <span id="nombre-mesa-contador" className="text-xs font-normal tabular-nums" aria-live="polite">
            {largoVisible(nombre.trim())}/{NOMBRE_MAX}
          </span>
        </label>
        <button type="submit" className={`${botonPrincipal} min-h-12 w-full sm:w-auto sm:self-start`} disabled={ocupado || nombre.trim() === "" || largoVisible(nombre.trim()) > NOMBRE_MAX}>
          {ocupado ? t.personas.agregando : t.personas.agregar}
        </button>
        <Avisos error={error} hecho={null} />
      </form>
    </section>
  );
}
