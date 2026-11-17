"use client";

import { useAuth } from "@clerk/nextjs";
import { useConvexAuth, useMutation } from "convex/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { MensajesApi } from "@/bars";
import { api } from "@/convex/_generated/api";
import { RUTA_INGRESO } from "@/lib/acceso/clerk";
import { rutaDeAterrizaje } from "@/lib/acceso/aterrizaje";
import { mensajeDeError } from "@/lib/acceso/errores";
import { asegurarUsuario } from "./sesion";

/**
 * Parada después de ingresar (L6): corre `ensureUser` (que devuelve lo mismo que
 * `users:me`, pero también para quien no es personal) y lleva a cada rol a lo suyo.
 * Sin sesión vuelve al ingreso. Solo se monta con Clerk activo.
 */
export function Continuar({
  mensaje,
  errorIngreso,
  erroresApi,
}: {
  mensaje: string;
  errorIngreso: string;
  erroresApi: MensajesApi;
}) {
  const router = useRouter();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const { userId } = useAuth();
  const ensure = useMutation(api.users.ensureUser);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated) {
      router.replace(RUTA_INGRESO);
      return;
    }
    if (!userId) return;
    let vigente = true;
    asegurarUsuario(userId, () => ensure({})).then(
      (datos) => {
        if (vigente) router.replace(rutaDeAterrizaje(datos.permisos));
      },
      (e: unknown) => {
        if (vigente) setError(mensajeDeError(e, erroresApi));
      },
    );
    return () => {
      vigente = false;
    };
  }, [isLoading, isAuthenticated, userId, ensure, router, erroresApi]);

  return error === null ? (
    <p role="status" className="text-text-muted">
      {mensaje}
    </p>
  ) : (
    <div role="alert" className="flex flex-col gap-1">
      <p className="font-semibold text-danger">{errorIngreso}</p>
      <p className="text-text-muted">{error}</p>
    </div>
  );
}
