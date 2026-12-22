"use client";

import { TEXTOS_SIN_CONEXION as t } from "@/bars/la-cautiva/textos-sin-conexion";
import { CLAVE_ULTIMA, leerUltima } from "@/lib/sin-conexion/acceso";
import { useClaveLeida } from "@/lib/sin-conexion/almacen";
import { horaCorta } from "./hora";

/** The waiter's detail of the "sin conexión" banner: they keep working, and how old what they see is. */
export function DetalleBannerMozo() {
  const ultima = useClaveLeida(CLAVE_ULTIMA, leerUltima);
  return <>{t.banner(ultima === null ? null : horaCorta(ultima))}</>;
}
