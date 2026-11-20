"use client";

import type { ReactNode } from "react";
import type { NavItem } from "@/bars";
import { Grabado } from "./ornamentos/grabado";
import { useAcceso } from "./acceso/contexto";
import { Navegacion } from "./nav/navegacion";

/** Títulos de página: display serif con un filete fino debajo. */
const titulosDePagina = "[&>h1]:border-b [&>h1]:border-ornament/50 [&>h1]:pb-3";

/** Cuerpo de una entrada de personal: navegación (lateral en el panel) y contenido. */
export function MarcoStaff({
  titulo,
  nav,
  lateral,
  cabecera,
  salir,
  children,
}: {
  titulo: string;
  nav?: NavItem[];
  lateral: boolean;
  /** Logotipo + título, arriba de la barra lateral (solo pantallas anchas). */
  cabecera?: ReactNode;
  /** Salir, al pie de la barra lateral (solo pantallas anchas). */
  salir?: ReactNode;
  children: ReactNode;
}) {
  const acceso = useAcceso();
  if (lateral && nav) {
    return (
      <div className="flex flex-1 flex-col md:flex-row">
        <aside
          data-clima="noche"
          // Never taller than the screen: the nav scrolls inside and the user/sign-out block stays at the foot,
          // so the dark wood always covers the whole column and nothing spills onto the paper.
          className="border-b-2 border-accent/40 p-2 md:sticky md:top-0 md:flex md:h-dvh md:w-60 md:shrink-0 md:flex-col md:gap-5 md:self-start md:overflow-hidden md:border-r md:border-b-0 md:border-rule md:p-5"
        >
          {cabecera && <div className="hidden shrink-0 md:block">{cabecera}</div>}
          <div className="md:-mx-2 md:min-h-0 md:flex-1 md:overflow-y-auto md:px-2 md:[scrollbar-width:thin]">
            <Navegacion items={nav} variante="lateral" etiqueta={titulo} />
          </div>
          {salir && (
            <div className="hidden shrink-0 flex-col gap-3 border-t border-ornament/50 pt-4 md:flex">
              {acceso && (
                <p className="flex flex-col leading-tight">
                  <span className="truncate font-semibold text-text">{acceso.nombre}</span>
                  {acceso.rolNombre && <span className="text-sm text-text-muted">{acceso.rolNombre}</span>}
                </p>
              )}
              {salir}
            </div>
          )}
        </aside>
        <main className={`relative isolate flex min-w-0 flex-1 flex-col gap-6 overflow-hidden p-4 pb-24 md:p-10 md:pb-40 ${titulosDePagina}`}>
          {children}
          <Grabado
            variante="llanura"
            className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 text-ornament opacity-20"
          />
        </main>
      </div>
    );
  }
  return (
    <>
      {nav && (
        <div className="border-b border-ornament/50 px-2">
          <Navegacion items={nav} variante="pestanas" etiqueta={titulo} />
        </div>
      )}
      <main className={`flex flex-1 flex-col gap-6 p-4 ${titulosDePagina}`}>{children}</main>
    </>
  );
}
