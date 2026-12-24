"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Modal `<dialog>` de la carta: `lateral` es el panel del plato (pantalla completa en el celular),
 * si no, una ventana centrada. El navegador atrapa el foco, lo devuelve al cerrar y maneja Esc.
 */
export function Dialogo({
  etiqueta,
  alCerrar,
  lateral = false,
  children,
}: {
  etiqueta: string;
  alCerrar: () => void;
  lateral?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // Con algo tipeado, un clic afuera no puede tirar lo escrito.
  const tocado = useRef(false);
  useEffect(() => {
    const d = ref.current;
    if (d === null) return;
    if (!d.open) d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={etiqueta}
      onCancel={(e) => {
        e.preventDefault();
        alCerrar();
      }}
      onChange={() => {
        tocado.current = true;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !tocado.current) alCerrar();
      }}
      className={`overflow-y-auto overscroll-contain border-rule bg-bg p-0 text-text backdrop:bg-[rgb(0_0_0/0.65)] ${
        lateral
          ? "my-0 mr-0 ml-auto h-dvh max-h-dvh w-full max-w-full border-l sm:max-w-md"
          : "m-auto max-h-[90dvh] w-[min(32rem,calc(100%-2rem))] rounded-2xl border"
      }`}
    >
      {children}
    </dialog>
  );
}
