"use client";

import { useMutation } from "convex/react";
import { useRef, useState } from "react";
import type { BarCopy } from "@/bars";
import { TEXTOS_CUENTA as t } from "@/bars/la-cautiva/textos-cuenta";
import { botonPrincipal, botonSecundario } from "@/components/acceso/estilos";
import { Avisos } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import { mensajeDeError } from "@/lib/acceso/errores";
import { formatearPesos } from "@/lib/carta/dinero";

type Medio = "efectivo" | "transferencia";

/** cuenta-en-vivo S10: cobra el saldo completo de la mesa; confirma el total exacto antes de llamar. */
export function CobrarMesa({ mesaId, saldo, copy }: { mesaId: string; saldo: number; copy: BarCopy }) {
  const cobrar = useMutation(api.comandas.cobrar);
  const [abierto, setAbierto] = useState(false);
  const [medio, setMedio] = useState<Medio | null>(null);
  const [pendiente, setPendiente] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const enCurso = useRef(false);

  async function confirmar() {
    if (enCurso.current || medio === null) return;
    enCurso.current = true;
    setPendiente(true);
    setError(null);
    try {
      const r = await cobrar({ mesaId, medio });
      setHecho(t.cobrar.hecho(formatearPesos(r.total)));
      setAbierto(false);
      setMedio(null);
    } catch (e) {
      setError(mensajeDeError(e, copy.erroresApi));
    } finally {
      enCurso.current = false;
      setPendiente(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <Avisos error={error} hecho={hecho} />
      {!abierto ? (
        <button
          type="button"
          className={`${botonPrincipal} min-h-12`}
          onClick={() => {
            setAbierto(true);
            setHecho(null);
            setError(null);
          }}
        >
          {t.cobrar.boton}
        </button>
      ) : (
        <div role="group" aria-label={t.cobrar.titulo} className="flex flex-col gap-3">
          <p className="font-semibold">{t.cobrar.titulo}</p>
          <div className="grid grid-cols-2 gap-2">
            {(["efectivo", "transferencia"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={medio === m}
                disabled={pendiente}
                onClick={() => setMedio(m)}
                className={`${medio === m ? botonPrincipal : botonSecundario} min-h-12`}
              >
                {t.cobrar[m]}
              </button>
            ))}
          </div>
          <div className="flex gap-3">
            <button type="button" className={`${botonPrincipal} min-h-12 flex-1`} disabled={medio === null || pendiente} onClick={confirmar}>
              {pendiente ? t.cobrar.cobrando : medio === null ? t.cobrar.boton : t.cobrar.confirmar(t.cobrar[medio].toLowerCase(), formatearPesos(saldo))}
            </button>
            <button type="button" className={botonSecundario} disabled={pendiente} onClick={() => setAbierto(false)}>
              {t.cobrar.cancelar}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
