"use client";

import { useState } from "react";
import { TEXTOS_COMANDAS as tc } from "@/bars/la-cautiva/textos-comandas";
import { TEXTOS_SIN_CONEXION as t } from "@/bars/la-cautiva/textos-sin-conexion";
import { botonPeligro, botonPrincipal, botonSecundario, insigniaAcento, tarjeta } from "@/components/acceso/estilos";
import { useAvisoConexion } from "@/components/conexion/use-aviso-conexion";
import { comandasDeSesion, conProblemas, quitar, reintentar, sePuedeCorregir, type ComandaPendiente, type Pendiente } from "@/lib/sin-conexion/cola";
import { actualizarCola, devolverAComanda, useCola } from "@/lib/sin-conexion/store";
import { horaCorta } from "./hora";

function Lineas({ comanda }: { comanda: ComandaPendiente }) {
  return (
    <ul className="flex flex-col gap-1">
      {comanda.libres.map((l) => (
        <li key={l.id} className="font-semibold">
          {l.cantidad} × {l.nombre}
        </li>
      ))}
      {comanda.items.map((i) => (
        <li key={i.id}>
          <span className="font-semibold">
            {i.cantidad} × {i.nombre}
          </span>
          {i.variantes.length > 0 && <span className="text-sm text-text-muted"> {i.variantes.join(" · ")}</span>}
          {i.notas.trim() !== "" && <span className="block text-sm italic">{i.notas}</span>}
          {i.persona && <span className="block text-sm font-semibold text-primary">{tc.cargar.paraNombre(i.persona.nombre)}</span>}
        </li>
      ))}
    </ul>
  );
}

/** How much is still on the device, over the tables. */
export function ResumenPorEnviar() {
  const esperan = useCola().filter((p) => p.estado === "pendiente");
  const sinConexion = useAvisoConexion();
  const comandas = esperan.filter((p) => p.tipo === "comanda").length;
  const aperturas = esperan.length - comandas;
  // With connection a send takes an instant: it is not worth a notice.
  if (esperan.length === 0 || (!sinConexion && !esperan.some((p) => p.intentos > 0))) return null;
  return (
    <section aria-label={t.porEnviar.titulo} role="status" className={`${tarjeta} flex flex-col gap-1 border-2 border-accent`}>
      <p className="font-semibold">{[...(comandas > 0 ? [t.porEnviar.resumen(comandas)] : []), ...(aperturas > 0 ? [t.porEnviar.aperturas(aperturas)] : [])].join(" · ")}</p>
      {comandas > 0 && <p className="text-sm text-text-muted">{t.porEnviar.esperando}</p>}
    </section>
  );
}

/** The comandas of a table that the kitchen does not have yet. What never left can go back to be edited. */
export function PorEnviarDeMesa({ sessionId, alEditar }: { sessionId: string; alEditar: () => void }) {
  const comandas = comandasDeSesion(useCola(), sessionId);
  const sinConexion = useAvisoConexion();
  if (comandas.length === 0) return null;
  return (
    <section aria-label={t.porEnviar.titulo} className={`${tarjeta} flex flex-col gap-3 border-2 border-dashed border-accent`}>
      <h2 className="cartel text-xl">{t.porEnviar.titulo}</h2>
      <p className="text-sm text-text-muted">{sinConexion ? t.porEnviar.esperando : t.porEnviar.enviando}</p>
      <ul className="flex flex-col gap-3">
        {comandas.map((c) => (
          <li key={c.clave} className="flex flex-col gap-2 border-t border-rule pt-3">
            <span className={`${insigniaAcento} self-start`}>{t.porEnviar.tomada(horaCorta(c.creadoEn))}</span>
            <Lineas comanda={c} />
            {sePuedeCorregir(c) ? (
              <button
                type="button"
                className={`${botonSecundario} min-h-11 self-start`}
                onClick={() => {
                  devolverAComanda(c, sessionId);
                  alEditar();
                }}
              >
                {t.porEnviar.editar}
              </button>
            ) : (
              sinConexion && <p className="text-sm text-text-muted">{t.porEnviar.intentada}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * What the server did not take, with its reason. It stays until the waiter decides: a comanda is never dropped alone.
 * `sesionDe`: the open session of a table now, where a corrected comanda goes.
 */
export function ProblemasDeEnvio({ mesaId, sesionDe, alCorregir }: { mesaId?: string; sesionDe: (mesaId: string) => string | null; alCorregir: (mesaId: string) => void }) {
  const problemas = conProblemas(useCola(), mesaId);
  if (problemas.length === 0) return null;
  return (
    <section aria-label={t.problemas.titulo} role="alert" className="flex flex-col gap-3">
      <h2 className="cartel text-xl text-danger">{t.problemas.titulo}</h2>
      {problemas.map((p) => (
        <Problema key={p.clave} pendiente={p} sesion={sesionDe(p.mesaId)} alCorregir={() => alCorregir(p.mesaId)} />
      ))}
    </section>
  );
}

function Problema({ pendiente: p, sesion, alCorregir }: { pendiente: Pendiente; sesion: string | null; alCorregir: () => void }) {
  const [descartando, setDescartando] = useState(false);
  const sacar = () => actualizarCola((c) => quitar(c, p.clave));
  return (
    <div className={`${tarjeta} flex flex-col gap-3 border-2 border-danger`}>
      <p className="font-semibold">
        {p.tipo === "apertura" ? t.problemas.apertura(p.numero) : `${t.problemas.comanda(p.numero)} · ${t.porEnviar.tomada(horaCorta(p.creadoEn))}`}
      </p>
      <p className="font-semibold text-danger">{p.estado === "fallida" ? t.problemas.fallida : p.error}</p>
      {p.tipo === "comanda" && <Lineas comanda={p} />}
      {p.tipo === "comanda" && p.estado === "rechazada" && sesion === null && <p className="text-sm text-text-muted">{t.problemas.abrirPrimero}</p>}
      {descartando ? (
        <div role="group" aria-label={t.problemas.confirmarDescartar} className="flex flex-col gap-3">
          <p className="font-semibold">{t.problemas.confirmarDescartar}</p>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" className={botonPeligro} onClick={sacar}>
              {t.problemas.siDescartar}
            </button>
            <button type="button" className={botonSecundario} onClick={() => setDescartando(false)}>
              {t.problemas.noDescartar}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          {p.estado === "fallida" && (
            <button type="button" className={botonPrincipal} onClick={() => actualizarCola((c) => reintentar(c, p.clave))}>
              {t.problemas.reintentar}
            </button>
          )}
          {p.tipo === "comanda" && p.estado === "rechazada" && sesion !== null && (
            <button
              type="button"
              className={botonPrincipal}
              onClick={() => {
                devolverAComanda(p, sesion);
                alCorregir();
              }}
            >
              {t.problemas.corregir}
            </button>
          )}
          {p.tipo === "comanda" ? (
            <button type="button" className={botonPeligro} onClick={() => setDescartando(true)}>
              {t.problemas.descartar}
            </button>
          ) : (
            p.estado === "rechazada" && (
              <button type="button" className={botonSecundario} onClick={sacar}>
                {t.problemas.entendido}
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}
