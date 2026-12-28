import Link from "next/link";
import type { ReactNode } from "react";
import type { NavItem } from "@/bars";
import { CerrarSesion } from "./acceso/cerrar-sesion";
import { CuerpoStaff } from "./acceso/cuerpo-staff";
import { ConnectionBanner } from "./conexion/connection-banner";
import { PreferenciasAvisos } from "./avisos/preferencias-avisos";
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
  sinRed = false,
  detalleSinConexion,
  children,
}: {
  titulo: string;
  inicio: string;
  nav?: NavItem[];
  /** Permission the whole entry needs (mozo, cocina). */
  requiere?: string;
  /** Owner panel: dark sidebar on wide screens, paper content. */
  lateral?: boolean;
  /** modo-offline: the entry keeps working without connection (mozo). */
  sinRed?: boolean;
  /** What the "sin conexión" banner says on this entry. */
  detalleSinConexion?: ReactNode;
  children: ReactNode;
}) {
  const { bar, copy } = currentBar();
  const activo = clerkConfigurado();

  const cabecera = (
    <Link href={inicio} className="flex flex-col items-center gap-2 border-b border-ornament/50 pb-4 text-center">
      <Logotipo nombre={bar.nombre} tamano="sm" />
      <span className="rotulo text-on-barra">{titulo}</span>
    </Link>
  );
  // panel-contadores S1: the push preferences live with the account controls (sidebar foot on desktop, "Más" sheet on phones).
  const avisos = lateral ? <PreferenciasAvisos compacto copy={copy.avisos} erroresApi={copy.erroresApi} /> : null;
  const salir = activo ? (
    <>
      {avisos}
      <CerrarSesion etiqueta={copy.acceso.cerrarSesion} className="w-full" />
    </>
  ) : null;

  return (
    <div
      className={`flex min-h-dvh flex-col ${lateral ? "bg-bg" : ""}`}
    >
      <ConnectionBanner titulo={copy.conexion.sinConexion} detalle={detalleSinConexion ?? copy.conexion.detalle} />
      <div className="relative flex flex-1 flex-col">
        <header
          className={`flex items-center gap-3 border-b-2 border-accent/40 px-4 py-2 shadow-md ${lateral ? "barra md:hidden" : "flex-wrap lg:h-16 lg:flex-nowrap lg:justify-between lg:px-8"}`}
        >
          <Link href={inicio} className="flex min-w-0 items-baseline gap-3">
            <Logotipo nombre={bar.nombre} tamano="sm" enLinea />
            <span aria-hidden="true" className="text-2xl text-text-muted">·</span>
            <span className="cartel truncate text-2xl text-text">{titulo}</span>
          </Link>
          {activo && !lateral && <CerrarSesion etiqueta={copy.acceso.cerrarSesion} />}
        </header>
        <CuerpoStaff
          activo={activo}
          titulo={titulo}
          nav={nav}
          lateral={lateral}
          sinRed={sinRed}
          requiere={requiere}
          textos={copy.acceso}
          erroresApi={copy.erroresApi}
          cabecera={cabecera}
          salir={salir}
          paraRevisar={copy.panel.paraRevisar}
          textosMas={lateral ? copy.panel.mas : undefined}
          etiquetaAreas={copy.panel.areas}
          areas={[
            { titulo: copy.panel.titulo, href: "/panel", nav: copy.panel.nav },
            { titulo: copy.mozo.titulo, href: "/mozo", requiere: copy.mozo.permiso, nav: copy.mozo.nav },
            { titulo: copy.cocina.titulo, href: "/cocina", requiere: copy.cocina.permiso },
          ]}
        >
          {children}
        </CuerpoStaff>
      </div>
    </div>
  );
}
