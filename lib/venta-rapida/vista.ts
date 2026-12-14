/** Cierre en curso: `cerrando` desde que se confirma hasta que `cerrar` devuelve el turno; `cerrado` hasta que se aprieta Volver. */
export type Cierre = { fase: "cerrando" } | { fase: "cerrado"; turnoId: string } | null;
export type VistaPantalla = "cerrando" | "listado" | "cargando" | "abrir" | "vender";

/**
 * S4: qué muestra `/panel/venta-rapida`. Un cierre confirmado manda sobre `actual`: aunque ya sea null (o el `detalle`
 * siga cargando), nunca se ve el estado "Abrir" entre el diálogo y el listado final.
 */
export function vistaPantalla({ cierre, turno, carta }: { cierre: Cierre; turno: unknown; carta: unknown }): VistaPantalla {
  if (cierre?.fase === "cerrando") return "cerrando";
  if (cierre?.fase === "cerrado") return "listado";
  if (turno === undefined || carta === undefined) return "cargando";
  return turno === null ? "abrir" : "vender";
}
