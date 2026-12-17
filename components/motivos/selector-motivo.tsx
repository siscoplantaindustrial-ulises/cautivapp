"use client";

import { useState } from "react";
import { botonSecundario, botonSeleccionado, campo, etiqueta } from "@/components/acceso/estilos";
import { OTRO, resolverMotivo } from "@/lib/motivos/motivos";

/**
 * Quick-reason picker: one button per reason; "Otro" reveals a required text input.
 * `onChange` receives the motivo to send, or null while the choice is incomplete.
 */
export function SelectorMotivo({
  motivos,
  onChange,
  legend = "Motivo",
}: {
  motivos: readonly string[];
  onChange: (motivo: string | null) => void;
  legend?: string;
}) {
  const [seleccion, setSeleccion] = useState<string | null>(null);
  const [texto, setTexto] = useState("");

  function elegir(m: string) {
    setSeleccion(m);
    onChange(resolverMotivo(m, texto));
  }

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-sm font-semibold text-text-muted">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {motivos.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={seleccion === m}
            className={seleccion === m ? botonSeleccionado : botonSecundario}
            onClick={() => elegir(m)}
          >
            {m}
          </button>
        ))}
      </div>
      {seleccion === OTRO && (
        <label className={etiqueta}>
          Contá el motivo
          <input
            className={campo}
            value={texto}
            maxLength={500}
            required
            onChange={(e) => {
              setTexto(e.target.value);
              onChange(resolverMotivo(OTRO, e.target.value));
            }}
          />
        </label>
      )}
    </fieldset>
  );
}
