"use client";

import type { ReactNode } from "react";
import type { NavItem } from "@/bars";
import { useAcceso } from "./acceso/contexto";
import { BarraInferior } from "./nav/barra-inferior";
import { Navegacion } from "./nav/navegacion";
import { SelectorArea } from "./nav/selector-area";
import type { Area } from "@/lib/acceso/areas";
import type { BarCopy } from "@/bars";

/** Títulos de página: display serif con un filete fino debajo. */
const titulosDePagina = "[&>h1]:border-b [&>h1]:border-ornament/50 [&>h1]:pb-3";

/** Cuerpo de una entrada de personal: navegación (lateral en el panel) y contenido. */
export function MarcoStaff({
  titulo,
  nav: todas,
  lateral,
  cabecera,
  salir,
  textosMas,
  areas,
  etiquetaAreas,
  children,
}: {
  titulo: string;
  nav?: NavItem[];
  lateral: boolean;
  /** Logotipo + título, arriba de la barra lateral (solo pantallas anchas). */
  cabecera?: ReactNode;
  /** Salir, al pie de la barra lateral (solo pantallas anchas). */
  salir?: ReactNode;
  /** Textos de "Más" en la barra de abajo (celular). Sin esto no hay barra de abajo. */
  textosMas?: BarCopy["panel"]["mas"];
  areas: readonly Area[];
  etiquetaAreas: string;
  children: ReactNode;
}) {
  const acceso = useAcceso();
  // Sections that do not exist yet are not shown: a switched-off item only gets in the way.
  const nav = todas?.filter((i) => i.disponible);
  if (lateral && nav) {
    return (
      <div className="flex flex-1 flex-col md:flex-row">
        <SelectorArea areas={areas} etiqueta={etiquetaAreas} className="px-4 pt-3 md:hidden" />
        <aside
          // Never taller than the screen: the nav scrolls inside and the user/sign-out block stays at the foot,
          // so the dark wood always covers the whole column and nothing spills onto the paper.
          className="hidden md:sticky md:top-0 md:flex md:h-dvh md:w-60 md:shrink-0 md:flex-col md:gap-5 md:self-start md:overflow-hidden md:border-r md:border-rule md:p-5 barra"
        >
          {cabecera && <div className="hidden shrink-0 md:block">{cabecera}</div>}
          <SelectorArea areas={areas} etiqueta={etiquetaAreas} className="shrink-0 self-center" />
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
        {/* `clip` y no `hidden`: con `hidden` nada de adentro puede quedar `sticky`. */}
        <main className={`relative isolate flex min-w-0 flex-1 flex-col gap-6 overflow-x-clip p-4 max-md:[overflow-wrap:anywhere] pb-[calc(7rem+env(safe-area-inset-bottom))] md:p-10 ${titulosDePagina}`}>
          {children}
        </main>
        {textosMas && <BarraInferior items={nav} etiqueta={titulo} textos={textosMas} salir={salir} />}
      </div>
    );
  }
  return (
    <>
      {/* On a computer the tabs share the header row (`h-16` in StaffShell) instead of taking a second one. */}
      <div className="flex flex-wrap items-center gap-x-4 border-b border-ornament/50 px-2 empty:hidden lg:pointer-events-none lg:absolute lg:inset-x-0 lg:top-0 lg:flex lg:h-16 lg:items-center lg:justify-center lg:border-0 lg:[&_a]:pointer-events-auto">
        {nav && <Navegacion items={nav} variante="pestanas" etiqueta={titulo} />}
        <SelectorArea areas={areas} etiqueta={etiquetaAreas} className="py-2" />
      </div>
      <main className={`mx-auto flex w-full max-w-[120rem] flex-1 flex-col gap-6 p-4 lg:px-8 lg:pb-8 ${titulosDePagina}`}>{children}</main>
    </>
  );
}
