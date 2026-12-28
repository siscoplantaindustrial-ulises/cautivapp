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
import type { Area } from "@/lib/acceso/areas";
import { filtrarNav, puedeEntrar } from "@/lib/acceso/nav";
import { EnvioDeCola } from "@/components/sin-conexion/envio-de-cola";
import { useAccesoLocal, useRecordarAcceso } from "@/components/sin-conexion/use-acceso-local";
import { VueltaRapida } from "@/components/sin-conexion/vuelta-rapida";
import type { AccesoGuardado } from "@/lib/sin-conexion/acceso";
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
  /** Textos del botón y la hoja "Más" de la barra de abajo del panel en el celular. */
  textosMas?: BarCopy["panel"]["mas"];
  /** Panel, mozo y cocina, para pasar de una a otra. */
  areas: readonly Area[];
  etiquetaAreas: string;
  /** Etiqueta accesible de los contadores del panel, con `{n}`. */
  paraRevisar?: string;
  /** modo-offline: the entry opens without connection for whoever was using it on this device (mozo). */
  sinRed?: boolean;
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
        textosMas={props.textosMas}
        areas={props.areas}
        etiquetaAreas={props.etiquetaAreas}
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

  const listo = isAuthenticated && asegurado !== null && asegurado.userId === userId ? asegurado : null;
  const activa = listo !== null && "datos" in listo && listo.datos.estado === "activa";
  // modo-offline: without connection there is nobody to confirm the session; the last one on this device keeps working.
  const local = useAccesoLocal(props.sinRed === true, listo !== null);
  if (activa || local !== null) {
    return (
      <LimiteSinAcceso key={activa ? userId : local!.userId} fallback={sinAcceso}>
        <ConMe {...props} userId={activa ? userId! : null} local={local} verificando={verificando} sinAcceso={sinAcceso} />
      </LimiteSinAcceso>
    );
  }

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
  return sinAcceso;
}

/** `users:me` falla para quien ya no es miembro activo (p. ej. lo desactivaron con la sesión abierta). */
function ConMe({
  titulo,
  nav,
  lateral,
  requiere,
  cabecera,
  salir,
  textosMas,
  areas,
  etiquetaAreas,
  paraRevisar = "{n}",
  sinRed = false,
  erroresApi,
  children,
  userId,
  local,
  verificando,
  sinAcceso,
}: Props & { /** Null while the session is not confirmed. */ userId: string | null; local: AccesoGuardado | null; verificando: ReactNode; sinAcceso: ReactNode }) {
  const confirmado = useQuery(api.users.me, userId === null ? "skip" : {});
  useRecordarAcceso(
    sinRed && userId !== null && confirmado !== undefined
      ? { userId, nombre: confirmado.nombre, email: confirmado.email, rolNombre: confirmado.rolNombre, permisos: [...confirmado.permisos] }
      : null,
  );
  // The copy also covers the instant between the session being confirmed and its data arriving: the screen never blinks.
  const [previo] = useState(local);
  const me = confirmado ?? local ?? previo ?? undefined;
  if (me === undefined) return verificando;
  if (!puedeEntrar(me.permisos, { requiere, nav })) return sinAcceso;
  return (
    <AccesoProvider valor={{ nombre: me.nombre, email: me.email, rolNombre: me.rolNombre, permisos: me.permisos }}>
      <EnvioDeCola mensajes={erroresApi} />
      <VueltaRapida />
      <ConContadores activo={lateral} plantilla={paraRevisar}>
        <MarcoStaff titulo={titulo} nav={nav && filtrarNav(nav, me.permisos)} lateral={lateral} cabecera={cabecera} salir={salir} textosMas={textosMas} areas={areas} etiquetaAreas={etiquetaAreas}>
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
