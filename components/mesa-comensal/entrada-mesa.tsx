"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import { textosMesa } from "@/bars/la-cautiva/textos-mesa";
import { api } from "@/convex/_generated/api";
import { RUTA_CARTA, RUTA_MESA, codigoValido, resolverIngreso, soloDigitos, vistaLanding } from "@/lib/mesa-comensal/acceso";
import { botonPrincipal, campo, etiqueta, tarjeta } from "@/components/acceso/estilos";
import { dispositivoActual, useAcceso } from "./use-acceso";

const t = textosMesa;

/** S4 S6 S9 S18: landing of the table QR (`/m/<qrId>`). */
export function EntradaMesa({ qrId }: { qrId: string }) {
  const router = useRouter();
  const { acceso, cargado, guardar } = useAcceso();
  const mesa = useQuery(api.mesas.porQr, { qrId });
  const propio = acceso !== null && acceso.qrId === qrId ? acceso : null;
  const sesion = useQuery(api.mesas.sesion, propio ? { qrId, token: propio.token } : "skip");
  const vista = !cargado ? "cargando" : vistaLanding(mesa, propio, propio ? sesion : undefined);

  useEffect(() => {
    if (vista === "carta") router.replace(RUTA_CARTA);
    if (vista === "mesa") router.replace(RUTA_MESA);
  }, [vista, router]);

  if (vista === "cargando" || vista === "carta" || vista === "mesa") {
    return <p className="text-text-muted">{t.cargando}</p>;
  }
  if (vista === "no_encontrada" || mesa == null) {
    return (
      <div className={`${tarjeta} flex flex-col items-start gap-4`}>
        <p className="cartel text-2xl">{t.noEncontrada.titulo}</p>
        <p className="font-serif text-lg text-text-muted italic">{t.noEncontrada.texto}</p>
        <Link href={RUTA_CARTA} className={botonPrincipal}>
          {t.noEncontrada.carta}
          <span aria-hidden="true">→</span>
        </Link>
      </div>
    );
  }
  return (
    <FormularioCodigo
      qrId={qrId}
      numero={mesa.numero}
      onUnido={(token) => {
        guardar({ qrId, token });
        router.replace(RUTA_MESA);
      }}
    />
  );
}

function FormularioCodigo({ qrId, numero, onUnido }: { qrId: string; numero: number; onUnido: (token: string) => void }) {
  const unirse = useMutation(api.mesas.unirse);
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!codigoValido(codigo)) {
      setError(t.codigo.formato);
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      const r = resolverIngreso(await unirse({ qrId, codigo, dispositivo: dispositivoActual() }));
      if (r.tipo === "ok") {
        onUnido(r.token);
        return;
      }
      setError(r.mensaje);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      setError(msg.includes(t.codigo.formato) ? t.codigo.formato : t.codigo.error);
    }
    setEnviando(false);
  }

  return (
    <form onSubmit={enviar} className={`${tarjeta} flex flex-col gap-4`} noValidate>
      <h1 className="cartel text-4xl">{t.mesa(numero)}</h1>
      <p className="font-serif text-lg text-text-muted italic">{t.codigo.intro}</p>
      <label className={etiqueta}>
        {t.codigo.etiqueta}
        <input
          className={`${campo} cifras text-center text-2xl tracking-[0.4em]`}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={6}
          value={codigo}
          onChange={(e) => setCodigo(soloDigitos(e.target.value))}
          aria-invalid={error !== null}
        />
      </label>
      {error !== null && (
        <p role="alert" className="font-semibold text-danger">
          {error}
        </p>
      )}
      <button type="submit" className={botonPrincipal} disabled={enviando || codigo.length !== 6}>
        {enviando ? t.codigo.entrando : t.codigo.entrar}
      </button>
    </form>
  );
}
