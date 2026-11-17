import type { ReactNode } from "react";
import { Guarda } from "./guarda";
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
      <Guarda className="max-w-xs" />
      <h1 className="cartel max-w-lg text-5xl text-primary">{titulo}</h1>
      <p className="max-w-md font-serif text-xl text-text-muted italic">{texto}</p>
      <div className="flex flex-wrap justify-center gap-3">{children}</div>
    </main>
  );
}

export const botonPrincipal =
  "inline-flex min-h-12 items-center justify-center rounded-md bg-primary px-6 font-bold text-on-primary transition-transform active:scale-95";
export const botonSecundario =
  "inline-flex min-h-12 items-center justify-center rounded-md border border-rule px-6 font-semibold text-text";
