"use client";

import type { ReactNode } from "react";
import type { NavItem } from "@/bars";
import { Navegacion } from "./nav/navegacion";

/** Cuerpo de una entrada de personal: navegación (lateral en el panel) y contenido. */
export function MarcoStaff({
  titulo,
  nav,
  lateral,
  children,
}: {
  titulo: string;
  nav?: NavItem[];
  lateral: boolean;
  children: ReactNode;
}) {
  if (lateral && nav) {
    return (
      <div className="flex flex-1 flex-col md:flex-row">
        <aside className="border-b border-rule p-2 md:w-56 md:shrink-0 md:border-r md:border-b-0">
          <Navegacion items={nav} variante="lateral" etiqueta={titulo} />
        </aside>
        <main className="flex flex-1 flex-col gap-6 p-4 md:p-6">{children}</main>
      </div>
    );
  }
  return (
    <>
      {nav && (
        <div className="border-b border-rule px-2">
          <Navegacion items={nav} variante="pestanas" etiqueta={titulo} />
        </div>
      )}
      <main className="flex flex-1 flex-col gap-6 p-4">{children}</main>
    </>
  );
}
