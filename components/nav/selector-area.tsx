"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAcceso } from "@/components/acceso/contexto";
import { useAvisoConexion } from "@/components/conexion/use-aviso-conexion";
import { areasVisibles, type Area } from "@/lib/acceso/areas";

/** Panel | Mozo | Cocina: only for whoever can open more than one. */
export function SelectorArea({ areas, etiqueta, className = "" }: { areas: readonly Area[]; etiqueta: string; className?: string }) {
  const pathname = usePathname();
  const acceso = useAcceso();
  // The other areas need the network: offline, leaving the waiter's screen would lead to an error page.
  const sinConexion = useAvisoConexion();
  const visibles = acceso === null || sinConexion ? [] : areasVisibles(areas, acceso.permisos);
  if (visibles.length === 0) return null;
  return (
    <nav aria-label={etiqueta} className={className}>
      <ul className="flex w-fit gap-1 rounded-full border border-rule p-1">
        {visibles.map((a) => {
          const activa = pathname === a.href || pathname.startsWith(`${a.href}/`);
          return (
            <li key={a.href}>
              <Link
                href={a.href}
                aria-current={activa ? "true" : undefined}
                className={`flex min-h-11 items-center rounded-full px-3.5 text-sm font-semibold transition-colors in-[.barra]:px-2.5 ${activa ? "bg-seleccion text-on-seleccion! hover:text-on-seleccion! in-[.barra]:ring-2 in-[.barra]:ring-on-seleccion" : "text-text-muted hover:text-text"}`}
              >
                {a.titulo}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
