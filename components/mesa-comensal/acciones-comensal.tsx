"use client";

import { useMutation } from "convex/react";
import { useMemo, useState } from "react";
import type { MensajesApi } from "@/bars";
import { TEXTOS_CUENTA as t } from "@/bars/la-cautiva/textos-cuenta";
import { Avisos } from "@/components/acceso/use-accion";
import { Chips } from "@/components/cuenta/chips";
import type { AccionesCuentaPorPersona } from "@/components/cuenta/cuenta-por-persona";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { Cuenta } from "@/convex/_lib/cuenta";
import { mensajeDeError } from "@/lib/acceso/errores";
import { accionDeReclamo, accionDeSegmento, duenoDeItem, type Dueno, vistaDeReclamo } from "@/lib/mesa-comensal/soy";

const segmento = "inline-flex min-h-12 flex-1 items-center justify-center border px-4 text-base font-semibold transition active:scale-[0.97] disabled:opacity-50";
const segmentoActivo = "border-primary bg-primary text-on-primary";
const segmentoInactivo = "border-rule bg-surface text-text";

/**
 * Two-option control under each item: exactly one is pressed (mine / the table's). Tapping the pressed one does nothing;
 * tapping the other flips it through `alElegir` (the same claim/release toggle). If only other people have the item neither
 * is pressed and «Es de la mesa» has nothing to release.
 */
export function SelectorDueno({ dueno, deshabilitado, alElegir }: { dueno: Dueno; deshabilitado: boolean; alElegir: (toque: "mio" | "mesa") => void }) {
  const opcion = (toque: "mio" | "mesa", texto: string, redondeo: string) => {
    const presionado = dueno === toque;
    return (
      <button
        type="button"
        aria-pressed={presionado}
        disabled={deshabilitado || (toque === "mesa" && dueno === "otros")}
        onClick={() => {
          if (accionDeSegmento(dueno, toque) !== null) alElegir(toque);
        }}
        className={`${segmento} ${redondeo} ${presionado ? segmentoActivo : segmentoInactivo}`}
      >
        {presionado && <span aria-hidden>✓ </span>}
        {texto}
      </button>
    );
  };
  return (
    <div role="group" aria-label={t.reclamar.grupoDueno} className="flex w-full sm:w-auto sm:self-start">
      {opcion("mio", t.reclamar.esMio, "rounded-l-full")}
      {opcion("mesa", t.reclamar.esDeLaMesa, "-ml-px rounded-r-full")}
    </div>
  );
}

/**
 * pago-por-items T4 (S3 S6): the diner's actions under each item of the grouped bill: «Es mío» (with «Soy …») and
 * "¿De quién es?" to add or remove any name. A paid, in-process or partly taken item shows as locked. The server decides;
 * its error (e.g. "ya está pagado") is shown as it comes.
 */
export function useAccionesComensal({ qrId, token, cuenta, soy, erroresApi }: { qrId: string; token: string; cuenta: Cuenta; soy: string | null; erroresApi: MensajesApi }): {
  acciones: AccionesCuentaPorPersona;
  error: string | null;
} {
  const asignar = useMutation(api.personas.asignarComensal);
  const [ocupados, setOcupados] = useState<readonly string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const personas = useMemo(() => (cuenta.porPersona?.personas ?? []).map((p) => ({ id: p.id, nombre: p.nombre })), [cuenta]);

  async function alternar(itemId: string, personaId: string, asignadas: readonly string[]) {
    setOcupados((o) => [...o, itemId]);
    setError(null);
    try {
      await asignar({ qrId, token, itemId: itemId as Id<"orderItems">, personaId: personaId as Id<"sessionPersons">, accion: accionDeReclamo(asignadas, personaId) });
    } catch (e) {
      setError(mensajeDeError(e, erroresApi));
    } finally {
      setOcupados((o) => o.filter((x) => x !== itemId));
    }
  }

  const acciones: AccionesCuentaPorPersona = {
    tono: ({ itemId }) => {
      const v = vistaDeReclamo(cuenta, itemId, soy);
      if (!v.puedeCambiar) return undefined;
      const d = duenoDeItem(v);
      return d === "mesa" ? "atenuado" : d === "mio" ? "destacado" : undefined;
    },
    item: ({ itemId }) => {
      const v = vistaDeReclamo(cuenta, itemId, soy);
      if (!v.puedeCambiar) return <span className="text-sm text-text-muted">🔒 {t.reclamar.bloqueado}</span>;
      const ocupado = ocupados.includes(itemId);
      const dueno = duenoDeItem(v);
      return (
        <div className="flex w-full flex-col gap-2">
          {soy !== null && dueno !== "otros" && (
            <span className={`text-sm font-semibold ${dueno === "mio" ? "text-primary" : "text-text-muted"}`}>{dueno === "mio" ? t.reclamar.marcaMio : t.reclamar.marcaMesa}</span>
          )}
          {soy !== null && (
            <SelectorDueno dueno={dueno} deshabilitado={ocupado} alElegir={() => alternar(itemId, soy, v.personaIds)} />
          )}
          <details className="group">
            <summary className="flex min-h-12 cursor-pointer list-none items-center text-base font-semibold text-primary [&::-webkit-details-marker]:hidden">
              {t.reclamar.compartir}
            </summary>
            <div className="flex flex-col gap-2 pb-2">
              <p className="text-sm text-text-muted">{t.reclamar.ayuda}</p>
              <Chips
                etiqueta={t.reclamar.compartir}
                opciones={personas.map((p) => ({ id: p.id, texto: p.nombre }))}
                elegidas={v.personaIds}
                alElegir={(id) => alternar(itemId, id, v.personaIds)}
                deshabilitado={ocupado}
              />
            </div>
          </details>
        </div>
      );
    },
  };
  return { acciones, error };
}

export function ErrorReclamo({ error }: { error: string | null }) {
  return <Avisos error={error} hecho={null} />;
}
