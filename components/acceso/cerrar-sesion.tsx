"use client";

import { useClerk } from "@clerk/nextjs";
import { TEXTOS_SIN_CONEXION } from "@/bars/la-cautiva/textos-sin-conexion";
import { RUTA_INGRESO } from "@/lib/acceso/clerk";
import { botonSecundario } from "@/components/pagina-aviso";
import { olvidarDatos } from "@/lib/sin-conexion/almacen";
import { colaGuardada } from "@/lib/sin-conexion/store";
import { olvidarSesiones } from "./sesion";

/** Salir de la sesión de Clerk. Solo se monta cuando Clerk está activo. */
export function CerrarSesion({ etiqueta, className = "ml-auto" }: { etiqueta: string; className?: string }) {
  const { signOut } = useClerk();
  return (
    <button
      type="button"
      className={`${botonSecundario} ${className}`}
      onClick={() => {
        // modo-offline: the unsent comandas stay on the device; the copies of the bar's data do not.
        const sinMandar = colaGuardada().length;
        if (sinMandar > 0 && !window.confirm(TEXTOS_SIN_CONEXION.salir(sinMandar))) return;
        olvidarSesiones();
        olvidarDatos();
        void signOut({ redirectUrl: RUTA_INGRESO });
      }}
    >
      {etiqueta}
    </button>
  );
}
