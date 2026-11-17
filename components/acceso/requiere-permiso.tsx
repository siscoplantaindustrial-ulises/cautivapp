"use client";

import type { ReactNode } from "react";
import type { BarCopy } from "@/bars";
import { useAcceso } from "./contexto";
import { SinAcceso } from "./sin-acceso";

/**
 * Pantallas que consultan al servidor con un permiso concreto: si el usuario no lo
 * tiene (o no hay sesión) se muestra "sin acceso" en vez de disparar un error.
 */
export function RequierePermiso({
  permiso,
  textos,
  children,
}: {
  permiso: string;
  textos: BarCopy["acceso"]["sinAcceso"];
  children: ReactNode;
}) {
  const acceso = useAcceso();
  if (!acceso || !acceso.permisos.includes(permiso)) {
    return <SinAcceso titulo={textos.titulo} texto={textos.texto} enlace={{ href: "/", label: textos.volver }} />;
  }
  return <>{children}</>;
}
