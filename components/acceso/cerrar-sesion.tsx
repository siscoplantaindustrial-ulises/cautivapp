"use client";

import { useClerk } from "@clerk/nextjs";
import { RUTA_INGRESO } from "@/lib/acceso/clerk";
import { botonSecundario } from "@/components/pagina-aviso";
import { olvidarSesiones } from "./sesion";

/** Salir de la sesión de Clerk. Solo se monta cuando Clerk está activo. */
export function CerrarSesion({ etiqueta, className = "ml-auto" }: { etiqueta: string; className?: string }) {
  const { signOut } = useClerk();
  return (
    <button
      type="button"
      className={`${botonSecundario} ${className}`}
      onClick={() => {
        olvidarSesiones();
        void signOut({ redirectUrl: RUTA_INGRESO });
      }}
    >
      {etiqueta}
    </button>
  );
}
