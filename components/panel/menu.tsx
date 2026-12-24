"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

export interface OpcionMenu {
  texto: string;
  alElegir: () => void;
  deshabilitada?: boolean;
  peligro?: boolean;
}

/** Botón que despliega una lista corta de acciones. Se cierra al elegir, con Esc o al salir. */
export function Menu({
  etiqueta,
  claseBoton,
  opciones,
  deshabilitado = false,
  children,
}: {
  /** Nombre accesible del botón; incluye el texto visible. */
  etiqueta: string;
  claseBoton: string;
  opciones: OpcionMenu[];
  deshabilitado?: boolean;
  children: ReactNode;
}) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const afuera = (e: PointerEvent) => {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("pointerdown", afuera);
    return () => document.removeEventListener("pointerdown", afuera);
  }, [abierto]);

  return (
    <div
      ref={caja}
      className={`relative ${abierto ? "z-30" : "z-10"}`}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !abierto) return;
        e.stopPropagation();
        setAbierto(false);
        boton.current?.focus();
      }}
      onBlur={(e) => {
        // `relatedTarget` es null cuando Safari no enfoca el botón clicado: ahí cierra el clic afuera.
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setAbierto(false);
      }}
    >
      <button
        ref={boton}
        type="button"
        className={claseBoton}
        aria-label={etiqueta}
        aria-expanded={abierto}
        disabled={deshabilitado}
        onClick={() => setAbierto((v) => !v)}
      >
        {children}
      </button>
      {abierto && (
        <ul className="absolute top-full right-0 mt-1 flex w-60 flex-col rounded-xl border border-rule bg-bg p-1.5 shadow-lg">
          {opciones.map((o) => (
            <li key={o.texto}>
              <button
                type="button"
                className={`min-h-11 w-full rounded-lg px-3 text-left text-sm font-semibold hover:bg-seleccion hover:text-on-seleccion disabled:pointer-events-none disabled:opacity-40 ${o.peligro ? "text-danger" : ""}`}
                disabled={o.deshabilitada}
                onClick={() => {
                  setAbierto(false);
                  boton.current?.focus();
                  o.alElegir();
                }}
              >
                {o.texto}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
