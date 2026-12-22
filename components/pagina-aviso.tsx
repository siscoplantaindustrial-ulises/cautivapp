import type { ReactNode } from "react";
import { Logotipo } from "./logotipo";

/** Branded full-page message for errors and "not found". Never shows internals. */
export function PaginaAviso({
  nombre,
  titulo,
  texto,
  children,
}: {
  nombre: string;
  titulo: string;
  texto: string;
  children: ReactNode;
}) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 py-12 text-center">
      <Logotipo nombre={nombre} tamano="md" />
      <h1 className="cartel max-w-lg text-4xl text-primary sm:text-5xl">{titulo}</h1>
      <p className="max-w-md font-serif text-xl text-text-muted italic">{texto}</p>
      <div className="flex flex-wrap justify-center gap-3">{children}</div>
    </main>
  );
}

/** Forward action: filled wine (amber at night), rounded, slight inner highlight and a soft lift (rediseno-ui S1, S8). */
export const botonPrincipal =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-accion px-6 font-semibold text-on-accion shadow-[inset_0_1px_0_rgb(255_255_255/0.18),inset_0_-2px_0_rgb(0_0_0/0.16),var(--shadow-md)] transition hover:brightness-110 active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100";
/** Selected state of a toggle, tab or segmented button (seleccion, dark text); the gold fill keeps it apart from the dark bg. */
export const botonSeleccionado =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-on-seleccion bg-seleccion px-6 font-semibold text-on-seleccion shadow-md transition hover:brightness-105 active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100";
/** Secondary action ("Volver", filters): cream card with a hairline border. */
export const botonSecundario =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-rule bg-surface px-6 font-semibold text-text shadow-sm transition hover:border-ornament active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100";
