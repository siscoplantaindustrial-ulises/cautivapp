import { formatearHora } from "@/lib/listos/hora";
import { rellenar } from "./resumen";

/** El listado de lo vendido: lo que muestran el cierre y el historial, y lo que exportan CSV y PDF. Importes en centavos. */
export interface DatosListado {
  abiertoEn: number;
  /** `null` solo en la vista previa del cierre: el horario real se registra al confirmar. */
  cerradoEn: number | null;
  abiertoPor: { nombre: string } | null;
  cerradoPor: { nombre: string } | null;
  lineas: readonly { nombre: string; cantidad: number; precioUnitario: number; subtotal: number }[];
  total: number;
  cantidadItems: number;
}

/** Partes de fecha y hora en el reloj de `zona` (la del bar, nunca la del dispositivo). */
function partes(ms: number, zona: string) {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: zona,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(ms));
  const de = (tipo: string) => p.find((x) => x.type === tipo)?.value ?? "";
  return { anio: de("year"), mes: de("month"), dia: de("day") };
}

/** "dd/mm/aaaa". */
export function fechaCorta(ms: number, zona: string): string {
  const { anio, mes, dia } = partes(ms, zona);
  return `${dia}/${mes}/${anio}`;
}

/** "venta-rapida-AAAA-MM-DD_HHmm.ext" con el horario de cierre en la zona del bar. */
export function nombreArchivo(cerradoEn: number, zona: string, extension: "csv" | "pdf"): string {
  const { anio, mes, dia } = partes(cerradoEn, zona);
  return `venta-rapida-${anio}-${mes}-${dia}_${formatearHora(cerradoEn, zona).replace(":", "")}.${extension}`;
}

/** "12:05 a 15:30 h"; si cierra otro día, el cierre lleva la fecha. */
export function rangoHorario(desde: number, hasta: number, zona: string, plantilla: string): string {
  const mismoDia = fechaCorta(desde, zona) === fechaCorta(hasta, zona);
  const fin = `${mismoDia ? "" : `${fechaCorta(hasta, zona)} `}${formatearHora(hasta, zona)}`;
  return rellenar(plantilla, { desde: formatearHora(desde, zona), hasta: fin });
}

/** S4: confirma el cierre y recién después muestra el listado final del turno devuelto; si `cerrar` falla no muestra nada. */
export async function cerrarYMostrar(
  cerrar: () => Promise<{ turnoId: string }>,
  mostrar: (turnoId: string) => void,
): Promise<void> {
  const { turnoId } = await cerrar();
  mostrar(turnoId);
}
