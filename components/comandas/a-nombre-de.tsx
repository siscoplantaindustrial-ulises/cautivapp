"use client";

import { useState } from "react";
import { TEXTOS_COMANDAS as t } from "@/bars/la-cautiva/textos-comandas";
import { botonPrincipal, botonSecundario, campo, etiqueta } from "@/components/acceso/estilos";
import { Chips, type OpcionChip } from "@/components/cuenta/chips";
import { elegirNombreNuevo, unirPersonas, type PersonaDeItem } from "@/lib/comandas/comanda";

const MESA = "__mesa";
const idDe = (p: PersonaDeItem) => p.id ?? `n:${p.nombre.trim().toLowerCase()}`;

/**
 * pago-por-items S2 S11: "A nombre de". The people of the table as big wrapping chips, "De todos" (nobody) and "+ nombre".
 * The chosen one stays chosen while the waiter adds the next items: the parent keeps it. A new name is only a label until the
 * comanda is sent; the server creates it (or reuses the same name) then.
 */
export function ANombreDe({
  existentes,
  nuevas,
  destino,
  alElegir,
  alAgregarNombre,
  deshabilitado,
}: {
  existentes: readonly PersonaDeItem[];
  nuevas: readonly PersonaDeItem[];
  destino: PersonaDeItem | null;
  alElegir: (p: PersonaDeItem | null) => void;
  alAgregarNombre: (p: PersonaDeItem) => void;
  deshabilitado?: boolean;
}) {
  const [agregando, setAgregando] = useState(false);
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const personas = unirPersonas(existentes, nuevas);
  const opciones: OpcionChip[] = [{ id: MESA, texto: t.cargar.deLaMesa }, ...personas.map((p) => ({ id: idDe(p), texto: p.nombre }))];

  function agregar() {
    const r = elegirNombreNuevo(texto, personas);
    if (!r.ok) return setError(t.cargar.nombreErrores[r.motivo]);
    if (r.persona.id === undefined) alAgregarNombre(r.persona);
    alElegir(r.persona);
    setTexto("");
    setError(null);
    setAgregando(false);
  }

  return (
    <section aria-label={t.cargar.aNombreDe} className="flex flex-col gap-2">
      <span className={etiqueta}>{t.cargar.aNombreDe}</span>
      <Chips
        etiqueta={t.cargar.aNombreDe}
        opciones={opciones}
        elegidas={[destino === null ? MESA : idDe(destino)]}
        alElegir={(id) => alElegir(id === MESA ? null : (personas.find((p) => idDe(p) === id) ?? null))}
        deshabilitado={deshabilitado}
        extra={
          <button
            type="button"
            disabled={deshabilitado}
            onClick={() => setAgregando((a) => !a)}
            aria-expanded={agregando}
            className="inline-flex min-h-12 items-center justify-center rounded-full border border-dashed border-primary px-4 font-semibold text-primary disabled:opacity-50"
          >
            {t.cargar.nombreNuevo}
          </button>
        }
      />
      {agregando && (
        <div className="flex flex-col gap-2">
          <label className={etiqueta}>
            {t.cargar.nombreCampo}
            <input
              className={campo}
              maxLength={30}
              placeholder={t.cargar.nombreEjemplo}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  agregar();
                }
              }}
            />
          </label>
          {error && <p role="alert" className="font-semibold text-danger">{error}</p>}
          <div className="grid grid-cols-2 gap-3">
            <button type="button" className={`${botonPrincipal} min-h-12`} onClick={agregar}>
              {t.cargar.nombreAgregar}
            </button>
            <button type="button" className={`${botonSecundario} min-h-12`} onClick={() => setAgregando(false)}>
              {t.cargar.nombreCancelar}
            </button>
          </div>
        </div>
      )}
      {destino !== null && <p className="text-sm text-text-muted">{t.cargar.aNombreDeAyuda}</p>}
    </section>
  );
}
