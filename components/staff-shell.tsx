import Link from "next/link";
import type { ReactNode } from "react";
import type { NavItem } from "@/bars";
import { ClimaToggle } from "./clima/clima-toggle";
import { ConnectionBanner } from "./conexion/connection-banner";
import { Logotipo } from "./logotipo";
import { Navegacion } from "./nav/navegacion";
import { currentBar } from "@/lib/brand/current";

/**
 * Shared frame for staff entries: connection banner always on top,
 * a compact header and the entry's own navigation.
 */
export function StaffShell({
  titulo,
  inicio,
  nav,
  lateral = false,
  children,
}: {
  titulo: string;
  inicio: string;
  nav?: NavItem[];
  /** Owner panel: sidebar on wide screens, plain background (no texture). */
  lateral?: boolean;
  children: ReactNode;
}) {
  const { bar, theme, copy } = currentBar();
  const cabecera = (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-4 py-2">
      <Link href={inicio} className="flex items-baseline gap-3">
        <Logotipo nombre={bar.nombre} tamano="sm" enLinea />
        <span aria-hidden="true" className="text-2xl text-text-muted">·</span>
        <span className="cartel text-2xl text-primary">{titulo}</span>
      </Link>
      <ClimaToggle config={{ zonaHoraria: bar.zonaHoraria, ...theme.horario }} labels={copy.clima} />
    </header>
  );

  return (
    <div className={`flex min-h-dvh flex-col ${lateral ? "bg-bg" : ""}`}>
      <ConnectionBanner titulo={copy.conexion.sinConexion} detalle={copy.conexion.detalle} />
      {cabecera}
      {lateral && nav ? (
        <div className="flex flex-1 flex-col md:flex-row">
          <aside className="border-b border-rule p-2 md:w-56 md:shrink-0 md:border-r md:border-b-0">
            <Navegacion items={nav} variante="lateral" etiqueta={titulo} />
          </aside>
          <main className="flex flex-1 flex-col gap-6 p-4 md:p-6">{children}</main>
        </div>
      ) : (
        <>
          {nav && (
            <div className="border-b border-rule px-2">
              <Navegacion items={nav} variante="pestanas" etiqueta={titulo} />
            </div>
          )}
          <main className="flex flex-1 flex-col gap-6 p-4">{children}</main>
        </>
      )}
    </div>
  );
}
