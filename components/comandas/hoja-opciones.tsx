"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Bottom sheet for the options of the tapped product: it opens where the thumb is and the carta keeps its scroll.
 * Native modal <dialog>: the browser traps the focus, gives it back on close and Esc fires `cancel`.
 */
export function HojaOpciones({ etiqueta, alCerrar, children }: { etiqueta: string; alCerrar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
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
      onClick={(e) => {
        // The sheet has no padding of its own, so a click on the <dialog> itself is on the backdrop.
        if (e.target === e.currentTarget) alCerrar();
      }}
      className="mx-auto mt-auto mb-0 max-h-[88dvh] w-full max-w-xl overflow-y-auto overscroll-contain rounded-t-2xl bg-bg p-0 text-text backdrop:bg-black/60 sm:my-auto sm:rounded-2xl"
    >
      <div className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{children}</div>
    </dialog>
  );
}
