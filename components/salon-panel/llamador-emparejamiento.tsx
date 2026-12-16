"use client";

import { useMutation, useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { botonPrincipal, botonSecundario, campo, etiqueta } from "@/components/acceso/estilos";

export const BOTONES = ["A", "B", "C", "D"] as const;
export const MOTIVOS = [
  { value: "pedir_cuenta", label: "Pedir la cuenta" },
  { value: "quiero_pedir", label: "Quiero pedir" },
  { value: "necesito_algo", label: "Necesito algo" },
  { value: "otro", label: "Otro" },
] as const;
export type BotonLetra = (typeof BOTONES)[number];
export type Motivo = (typeof MOTIVOS)[number]["value"];

export const MOTIVOS_POR_DEFECTO: Record<BotonLetra, Motivo> = { A: "pedir_cuenta", B: "quiero_pedir", C: "necesito_algo", D: "otro" };

type Captura = { boton: BotonLetra; codigo: string };

/** Whole seconds left until `expiraEn` (never negative). */
export function segundosRestantes(expiraEn: number, ahora: number): number {
  return Math.max(0, Math.ceil((expiraEn - ahora) / 1000));
}

const reloj = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Live guided steps A → D, countdown, expiry and device notice. Pure: all state comes from props. */
export function VistaEmparejamiento({ capturas, siguienteBoton, segundos, aviso, expirado }: {
  capturas: Captura[];
  siguienteBoton: BotonLetra | null;
  segundos: number;
  aviso: string | null;
  expirado: boolean;
}) {
  const ultima = capturas[capturas.length - 1];
  const anuncio = expirado ? "Se terminó el tiempo" : siguienteBoton === null ? "Los cuatro botones están capturados" : ultima ? `Botón ${ultima.boton} capturado. Presioná ${siguienteBoton}` : `Presioná ${siguienteBoton}`;
  return (
    <div className="flex flex-col gap-3">
      <p role="status" aria-live="polite" className="sr-only">{anuncio}</p>
      {expirado
        ? <p className="font-semibold text-danger">Se terminó el tiempo</p>
        : siguienteBoton !== null && <p className="text-sm text-text-muted">Tiempo restante: <strong>{reloj(segundos)}</strong></p>}
      <ol className="grid gap-2 sm:grid-cols-4" aria-label="Botones del control">
        {BOTONES.map((b) => {
          const captura = capturas.find((c) => c.boton === b);
          const actual = !expirado && b === siguienteBoton;
          return <li key={b} aria-current={actual ? "step" : undefined} className={`rounded-lg border p-3 ${actual ? "border-accent bg-accent/10 font-semibold" : "border-rule"}`}>
            {captura ? <><strong>{b}</strong> · <code>{captura.codigo}</code> ✓</> : actual ? `Presioná ${b}` : <span className="text-text-muted">{b} · pendiente</span>}
          </li>;
        })}
      </ol>
      {aviso && !expirado && <p role="alert" className="text-sm font-semibold text-danger">{aviso}</p>}
    </div>
  );
}

/** Guided pairing: follows the pairing live, lets the admin adjust motivos and saves the remote. */
export function Emparejamiento({ emparejamientoId, motivosIniciales, onTerminar, onReintentar }: {
  emparejamientoId: Id<"waiterPairings">;
  motivosIniciales: Record<BotonLetra, Motivo>;
  /** Called when the pairing view should close (saved or cancelled). */
  onTerminar: () => void;
  onReintentar: () => Promise<void>;
}) {
  const estado = useQuery(api.llamadores.emparejamiento, { emparejamientoId });
  const cancelar = useMutation(api.llamadores.cancelarEmparejamiento);
  const guardarRemoto = useMutation(api.llamadores.guardarRemoto);
  const [ahora, setAhora] = useState(() => Date.now());
  const [motivos, setMotivos] = useState(motivosIniciales);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const montado = useRef(true);
  const cerrado = useRef(false);

  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Best effort: cancel an active pairing when the admin leaves the view. The timeout lets a Strict Mode remount cancel the cleanup.
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
      setTimeout(() => { if (!montado.current && !cerrado.current) void cancelar({ emparejamientoId }).catch(() => undefined); }, 0);
    };
  }, [cancelar, emparejamientoId]);

  if (estado === undefined) return <p className="text-text-muted">Preparando emparejamiento…</p>;

  const segundos = segundosRestantes(estado.expiraEn, ahora);
  const expirado = estado.estado === "expirado" || (estado.estado === "activo" && segundos <= 0);
  const completo = estado.capturas.length === BOTONES.length;

  async function cancelarYCerrar() {
    cerrado.current = true;
    try { await cancelar({ emparejamientoId }); } catch { /* best effort */ }
    onTerminar();
  }

  async function reintentar() {
    setError(null);
    try { await onReintentar(); } catch (e) { setError(e instanceof Error ? e.message : "No se pudo reiniciar el emparejamiento."); }
  }

  async function guardar() {
    if (estado === undefined) return;
    setError(null); setGuardando(true);
    try {
      await guardarRemoto({
        ...(estado.remotoId ? { remotoId: estado.remotoId } : {}),
        nombre: estado.nombre,
        tableId: estado.tableId,
        botones: BOTONES.map((boton) => ({ boton, codigo: estado.capturas.find((c) => c.boton === boton)?.codigo ?? "", motivo: motivos[boton] })),
        emparejamientoId,
      });
      cerrado.current = true;
      onTerminar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar el control.");
    } finally { setGuardando(false); }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-text-muted">Emparejando <strong>{estado.nombre}</strong>. Apretá cada botón del control, de a uno y en orden.</p>
      <VistaEmparejamiento capturas={estado.capturas} siguienteBoton={estado.siguienteBoton} segundos={segundos} aviso={estado.aviso} expirado={expirado && !completo} />
      {completo && <div className="grid gap-3 sm:grid-cols-2">
        {BOTONES.map((b) => <label key={b} className={etiqueta}>Acción del botón {b}
          <select className={campo} value={motivos[b]} onChange={(e) => setMotivos((m) => ({ ...m, [b]: e.target.value as Motivo }))}>
            {MOTIVOS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </label>)}
      </div>}
      <div className="flex flex-wrap gap-2">
        {completo && <button type="button" className={botonPrincipal} disabled={guardando} onClick={() => void guardar()}>{guardando ? "Guardando…" : "Guardar control"}</button>}
        {expirado && !completo && <button type="button" className={botonPrincipal} onClick={() => void reintentar()}>Reintentar</button>}
        <button type="button" className={botonSecundario} onClick={() => void cancelarYCerrar()}>Cancelar</button>
      </div>
      {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
    </div>
  );
}
