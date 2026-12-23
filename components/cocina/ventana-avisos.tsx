"use client";

import { useConvexConnectionState } from "convex/react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { BarCopy } from "@/bars";
import { botonSecundario } from "@/components/acceso/estilos";
import { porAvisar, sinEmpezar } from "@/lib/cocina/alerta";
import { TEXTOS_COCINA_EXTRA as extra } from "./textos";

/**
 * Ventana chica que queda encima de los demás programas (Document Picture-in-Picture, Chrome y
 * Edge de escritorio) y titila en silencio mientras haya comandas sin ver.
 */

type Textos = BarCopy["cocina"];
type Pedido = {
  _id: string;
  canal: "mesa" | "takeaway" | "vianda";
  mesa: number | null;
  cliente: string | null;
  items: { _id: string; nombre: string; cantidad: number; estadoPreparacion: string; anulado: boolean }[];
};

type DocumentPip = { requestWindow(opciones: { width: number; height: number }): Promise<Window> };
const documentPip = () => (window as unknown as { documentPictureInPicture?: DocumentPip }).documentPictureInPicture;

const CADA_5S = 5_000;

// Estilos propios: la ventana es un documento aparte, sin las hojas de la app. Un titileo por
// segundo: más rápido puede provocar convulsiones a personas sensibles.
const ESTILOS = `
  body { margin: 0; font-family: Georgia, serif; }
  .aviso { min-height: 100vh; box-sizing: border-box; display: flex; flex-direction: column; gap: 12px; padding: 16px; background: var(--c-bg); color: var(--c-text); }
  .aviso.alerta { background: var(--c-danger-tarjeta); color: var(--c-text); animation: titilar 1s steps(1, end) infinite; }
  @keyframes titilar { 50% { background: var(--c-tarjeta); color: var(--c-on-tarjeta); } }
  @media (prefers-reduced-motion: reduce) { .aviso.alerta { animation: none; } }
  h1 { margin: 0; font-size: clamp(1.75rem, 9vw, 4rem); line-height: 1.1; text-align: center; }
  ul { list-style: none; margin: 0; padding: 0; }
  .comandas { flex: 1; display: flex; flex-direction: column; gap: 16px; }
  .lugar { margin: 0; font-size: clamp(2rem, 12vw, 5rem); font-weight: 700; overflow-wrap: anywhere; }
  .item { font-size: clamp(1.1rem, 5vw, 2rem); overflow-wrap: anywhere; }
  .calma { flex: 1; display: flex; flex-direction: column; justify-content: center; text-align: center; font-size: 1.25rem; }
  .acciones { position: sticky; bottom: 8px; display: flex; gap: 8px; }
  button { flex: 1; min-height: 64px; border: 3px solid var(--c-text); border-radius: 12px; background: var(--c-bg); color: var(--c-text); font: inherit; font-size: 1.4rem; font-weight: 700; cursor: pointer; }
`;

/** La ventana no hereda el tema: se copian de la pestaña los colores que usa. */
function coloresDelTema(): string {
  const tema = getComputedStyle(document.documentElement);
  const colores = ["bg", "text", "tarjeta", "on-tarjeta", "danger-tarjeta"].map((c) => `--c-${c}:${tema.getPropertyValue(`--c-${c}`)};`);
  return `:root{${colores.join("")}}`;
}

export function ContenidoAviso({
  alertas,
  enCola,
  conectado,
  textos,
  alVer,
  alAbrir,
}: {
  alertas: readonly Pedido[];
  /** Comandas en la cola; `undefined` mientras carga. */
  enCola: number | undefined;
  conectado: boolean;
  textos: Textos;
  alVer: () => void;
  alAbrir: () => void;
}) {
  const t = extra.ventana;
  if (alertas.length === 0) {
    return (
      <main className="aviso">
        <div className="calma" role="status">
          <p>{!conectado ? t.sinConexion : enCola === undefined ? textos.cargando : t.sinNuevas}</p>
          {conectado && enCola !== undefined && enCola > 0 && <p>{t.enCola(enCola)}</p>}
        </div>
      </main>
    );
  }
  return (
    <main className="aviso alerta">
      <h1 role="alert">{t.titulo(alertas.length)}</h1>
      {!conectado && <p>{t.sinConexion}</p>}
      <ul className="comandas">
        {alertas.map((p) => (
          <li key={p._id}>
            <p className="lugar">{p.cliente ?? (p.mesa === null ? textos.canales[p.canal] : `${textos.canales.mesa} ${p.mesa}`)}</p>
            <ul>
              {sinEmpezar(p.items).map((i) => (
                <li key={i._id} className="item">
                  {i.cantidad} × {i.nombre}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      <div className="acciones">
        <button type="button" onClick={alVer}>
          {t.visto}
        </button>
        <button type="button" onClick={alAbrir}>
          {t.abrirCocina}
        </button>
      </div>
    </main>
  );
}

function Avisador({ ventana, pedidos, textos }: { ventana: Window; pedidos: readonly Pedido[] | undefined; textos: Textos }) {
  const { isWebSocketConnected } = useConvexConnectionState();
  const [vistos, setVistos] = useState<ReadonlyMap<string, number>>(() => new Map());
  const [ahora, setAhora] = useState(() => Date.now());

  // El reloj es el de la ventana flotante: el de la pestaña se frena cuando queda tapada.
  useEffect(() => {
    const id = ventana.setInterval(() => setAhora(Date.now()), CADA_5S);
    return () => ventana.clearInterval(id);
  }, [ventana]);

  const alertas = porAvisar(pedidos ?? [], vistos, ahora);

  function marcarVistas() {
    const momento = Date.now();
    setAhora(momento);
    setVistos((previos) => {
      const nuevos = new Map(previos);
      for (const p of alertas) for (const i of sinEmpezar(p.items)) nuevos.set(i._id, momento);
      return nuevos;
    });
  }

  return (
    <ContenidoAviso
      alertas={alertas}
      enCola={pedidos?.length}
      conectado={isWebSocketConnected}
      textos={textos}
      alVer={marcarVistas}
      alAbrir={() => {
        marcarVistas();
        window.focus();
      }}
    />
  );
}

const sinCambios = () => () => {};

/** Botón que abre y cierra la ventana. No aparece en navegadores que no la soportan. */
export function VentanaAvisos({ pedidos, textos }: { pedidos: readonly Pedido[] | undefined; textos: Textos }) {
  const soportada = useSyncExternalStore(
    sinCambios,
    () => documentPip() !== undefined,
    () => false,
  );
  const [ventana, setVentana] = useState<Window | null>(null);
  const abierta = useRef<Window | null>(null);

  // Al salir de la pantalla de cocina la ventana no tiene quién la actualice.
  useEffect(() => () => abierta.current?.close(), []);

  async function alternar() {
    if (ventana) {
      ventana.close();
      return;
    }
    // El navegador solo la abre como respuesta a un toque.
    const nueva = await documentPip()?.requestWindow({ width: 480, height: 600 });
    if (!nueva) return;
    const estilos = nueva.document.createElement("style");
    estilos.textContent = coloresDelTema() + ESTILOS;
    nueva.document.head.append(estilos);
    nueva.document.title = extra.ventana.nombre;
    nueva.addEventListener("pagehide", () => {
      abierta.current = null;
      setVentana(null);
    });
    abierta.current = nueva;
    setVentana(nueva);
  }

  if (!soportada) return null;
  return (
    <>
      <button type="button" aria-pressed={ventana !== null} className={`${botonSecundario} rounded-full px-6`} onClick={alternar}>
        {ventana ? extra.ventana.cerrar : extra.ventana.abrir}
      </button>
      {ventana && createPortal(<Avisador ventana={ventana} pedidos={pedidos} textos={textos} />, ventana.document.body)}
    </>
  );
}
