"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import type { NavItem } from "@/bars";
import { useAcceso } from "@/components/acceso/contexto";
import { Vacio } from "@/components/vacio";
import { primeraPestana } from "@/lib/panel/aterrizaje";

/**
 * `/panel` no tiene pantalla propia (panel-contadores S1): lleva a la primera pestaña que la
 * persona puede ver. Los permisos llegan por el contexto de acceso (cliente), así que la
 * redirección es del lado del cliente. Si no le queda ninguna, muestra el vacío.
 */
export function AterrizajeDelPanel({ nav, vacio }: { nav: readonly NavItem[]; vacio: { titulo: string; texto: string } }) {
  const router = useRouter();
  const acceso = useAcceso();
  const destino = primeraPestana(nav, acceso === null ? null : acceso.permisos)?.href ?? null;
  useEffect(() => {
    if (destino !== null) router.replace(destino);
  }, [destino, router]);
  return destino === null ? <Vacio {...vacio} /> : null;
}
