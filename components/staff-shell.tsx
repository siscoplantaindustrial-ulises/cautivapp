import Link from "next/link";
import type { ReactNode } from "react";
import type { NavItem } from "@/bars";
import { CerrarSesion } from "./acceso/cerrar-sesion";
import { CuerpoStaff } from "./acceso/cuerpo-staff";
import { ConnectionBanner } from "./conexion/connection-banner";
import { Logotipo } from "./logotipo";
import { currentBar } from "@/lib/brand/current";
import { clerkConfigurado } from "@/lib/acceso/clerk";

/**
 * Shared frame for staff entries: connection banner always on top,
 * a compact header (with sign-out) and the entry's own navigation,
 * filtered by the user's permissions (RF2).
 */
export function StaffShell({
  titulo,
  inicio,
  nav,
  requiere,
  lateral = false,
  children,
}: {
  titulo: string;
  inicio: string;
  nav?: NavItem[];
  /** Permission the whole entry needs (mozo, cocina). */
  requiere?: string;
  /** Owner panel: sidebar on wide screens, plain background (no texture). */
  lateral?: boolean;
  children: ReactNode;
}) {
  const { bar, copy } = currentBar();
  const activo = clerkConfigurado();

  return (
    <div className={`flex min-h-dvh flex-col ${lateral ? "bg-bg" : ""}`}>
      <ConnectionBanner titulo={copy.conexion.sinConexion} detalle={copy.conexion.detalle} />
      <header className="flex flex-wrap items-center gap-3 border-b border-rule px-4 py-2">
        <Link href={inicio} className="flex items-baseline gap-3">
          <Logotipo nombre={bar.nombre} tamano="sm" enLinea />
          <span aria-hidden="true" className="text-2xl text-text-muted">·</span>
          <span className="cartel text-2xl text-primary">{titulo}</span>
        </Link>
        {activo && <CerrarSesion etiqueta={copy.acceso.cerrarSesion} />}
      </header>
      <CuerpoStaff
        activo={activo}
        titulo={titulo}
        nav={nav}
        lateral={lateral}
        requiere={requiere}
        textos={copy.acceso}
        erroresApi={copy.erroresApi}
      >
        {children}
      </CuerpoStaff>
    </div>
  );
}
