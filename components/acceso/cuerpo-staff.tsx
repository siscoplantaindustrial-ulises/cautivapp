"use client";

import { useAuth } from "@clerk/nextjs";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { Component, useEffect, useState, type ReactNode } from "react";
import type { BarCopy, MensajesApi, NavItem } from "@/bars";
import { api } from "@/convex/_generated/api";
import { ContadoresDelPanel } from "@/components/nav/contadores";
import { MarcoStaff } from "@/components/staff-marco";
import { RUTA_INGRESO } from "@/lib/acceso/clerk";
import { mensajeDeError } from "@/lib/acceso/errores";
import { filtrarNav, puedeEntrar } from "@/lib/acceso/nav";
import { AccesoProvider } from "./contexto";
import { SinAcceso } from "./sin-acceso";
import { asegurarUsuario, type DatosPropios } from "./sesion";

interface Props {
  /** Clerk activo: sin esto la pantalla se ve como siempre, sin filtrar (CI e2e). */
  activo: boolean;
  titulo: string;
  nav?: NavItem[];
  lateral: boolean;
  /** Permiso que pide la entrada entera. */
  requiere?: string;
  textos: BarCopy["acceso"];
  erroresApi: MensajesApi;
  /** Logotipo + título y salir para la barra lateral del panel. */
  cabecera?: ReactNode;
  salir?: ReactNode;
  /** Controles de la cuenta que en pantallas angostas van arriba del contenido (el panel los tiene al pie de la barra lateral). */
  cuenta?: ReactNode;
  /** Etiqueta accesible de los contadores del panel, con `{n}`. */
  paraRevisar?: string;
  children: ReactNode;
}

const sinMarco = "flex flex-1 flex-col gap-6 p-4";

/**
 * Compuerta de las entradas de personal. La seguridad real es el servidor
 * (ADR-007); esto decide qué se muestra y evita llamar a lo que dará "sin permiso".
 */
export function CuerpoStaff(props: Props) {
  if (!props.activo) {
    return (
      <MarcoStaff
        titulo={props.titulo}
        nav={props.nav}
        lateral={props.lateral}
        cabecera={props.cabecera}
        salir={props.salir}
      >
        {props.children}
      </MarcoStaff>
    );
  }
  return <ConSesion {...props} />;
}

type Asegurado = { userId: string } & ({ datos: DatosPropios } | { error: string });

function ConSesion(props: Props) {
  const { textos, erroresApi } = props;
  const { isLoading, isAuthenticated } = useConvexAuth();
  const { userId } = useAuth();
  const ensure = useMutation(api.users.ensureUser);
  const [asegurado, setAsegurado] = useState<Asegurado | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !userId) return;
    let vigente = true;
    asegurarUsuario(userId, () => ensure({})).then(
      (datos) => {
        if (vigente) setAsegurado({ userId, datos });
      },
      (error: unknown) => {
        if (vigente) setAsegurado({ userId, error: mensajeDeError(error, erroresApi) });
      },
    );
    return () => {
      vigente = false;
    };
  }, [isAuthenticated, userId, ensure, erroresApi]);

  const verificando = (
    <p className={`${sinMarco} text-text-muted`} role="status">
      {textos.verificando}
    </p>
  );
  const sinAcceso = (
    <main className={sinMarco}>
      <SinAcceso
        titulo={textos.sinAcceso.titulo}
        texto={textos.sinAcceso.texto}
        enlace={{ href: "/", label: textos.sinAcceso.volver }}
      />
      {props.lateral && props.salir && <div className="hidden md:block md:max-w-60">{props.salir}</div>}
    </main>
  );

  if (isLoading) return verificando;
  if (!isAuthenticated) {
    return (
      <main className={sinMarco}>
        <SinAcceso
          titulo={textos.sinSesion.titulo}
          texto={textos.sinSesion.texto}
          enlace={{ href: RUTA_INGRESO, label: textos.sinSesion.accion }}
        />
      </main>
    );
  }
  const listo = asegurado && asegurado.userId === userId ? asegurado : null;
  if (!listo) return verificando;
  if ("error" in listo) {
    return (
      <main className={sinMarco}>
        <p role="alert" className="text-danger">
          {textos.errorIngreso} {listo.error}
        </p>
        {props.lateral && props.salir && <div className="hidden md:block md:max-w-60">{props.salir}</div>}
      </main>
    );
  }
  if (listo.datos.estado !== "activa") return sinAcceso;

  return (
    <LimiteSinAcceso key={userId} fallback={sinAcceso}>
      <ConMe {...props} verificando={verificando} sinAcceso={sinAcceso} />
    </LimiteSinAcceso>
  );
}

/** `users:me` falla para quien ya no es miembro activo (p. ej. lo desactivaron con la sesión abierta). */
function ConMe({
  titulo,
  nav,
  lateral,
  requiere,
  cabecera,
  salir,
  cuenta,
  paraRevisar = "{n}",
  children,
  verificando,
  sinAcceso,
}: Props & { verificando: ReactNode; sinAcceso: ReactNode }) {
  const me = useQuery(api.users.me);
  if (me === undefined) return verificando;
  if (!puedeEntrar(me.permisos, { requiere, nav })) return sinAcceso;
  return (
    <AccesoProvider valor={{ nombre: me.nombre, email: me.email, rolNombre: me.rolNombre, permisos: me.permisos }}>
      <ConContadores activo={lateral} plantilla={paraRevisar}>
        <MarcoStaff titulo={titulo} nav={nav && filtrarNav(nav, me.permisos)} lateral={lateral} cabecera={cabecera} salir={salir}>
          {lateral && cuenta && <div className="md:hidden">{cuenta}</div>}
          {children}
        </MarcoStaff>
      </ConContadores>
    </AccesoProvider>
  );
}

/** Solo el panel (lateral) lleva contadores en vivo; mozo y cocina quedan como estaban. */
function ConContadores({ activo, plantilla, children }: { activo: boolean; plantilla: string; children: ReactNode }) {
  return activo ? <ContadoresDelPanel plantilla={plantilla}>{children}</ContadoresDelPanel> : <>{children}</>;
}

class LimiteSinAcceso extends Component<{ fallback: ReactNode; children: ReactNode }, { fallo: boolean }> {
  state = { fallo: false };
  static getDerivedStateFromError() {
    return { fallo: true };
  }
  render() {
    return this.state.fallo ? this.props.fallback : this.props.children;
  }
}
