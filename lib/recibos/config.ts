import type { Bar } from "@/bars";
import type { ConfigRecibo } from "./pdf";

/** What a client component needs to print a receipt: the bar's identity data and receipt copy. */
export function configRecibo({ bar, copy }: Bar): ConfigRecibo {
  return {
    nombre: bar.nombre,
    ...(bar.direccion !== undefined && { direccion: bar.direccion }),
    ...(bar.cuit !== undefined && { cuit: bar.cuit }),
    ...(bar.telefono !== undefined && { telefono: bar.telefono }),
    zonaHoraria: bar.zonaHoraria,
    textos: copy.recibos,
  };
}
