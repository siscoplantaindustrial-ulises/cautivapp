/** Reglas puras del panel de take away (docs/features/take-away.md S8, S9, S4). */

import { haceMinutos } from "@/lib/cocina/cola";
import { formatearPesos } from "@/lib/carta/dinero";

export type Franja = { dia: number; desde: string; hasta: string };
export type ClaveSeccion = "pendiente" | "aceptado" | "en_preparacion" | "listo" | "revision";
export type Accion = "aceptar" | "rechazar" | "entregar";

/** Secciones del panel, en orden; "Para revisar" son los pedidos marcados por R5. */
export const SECCIONES: ReadonlyArray<{ clave: ClaveSeccion; titulo: string; vacio: string }> = [
  { clave: "pendiente", titulo: "Recibidos", vacio: "No hay pedidos nuevos." },
  { clave: "aceptado", titulo: "Aceptados", vacio: "Ningún pedido aceptado." },
  { clave: "en_preparacion", titulo: "En preparación", vacio: "Nada en preparación." },
  { clave: "listo", titulo: "Listos", vacio: "Ningún pedido listo para retirar." },
  { clave: "revision", titulo: "Para revisar", vacio: "Nada para revisar." },
];

/** Phone tab order (S9). "Para revisar" is appended only when it has orders. */
export const ORDEN_PESTANAS: readonly ClaveSeccion[] = ["listo", "pendiente", "aceptado", "en_preparacion"];

export function pestanasVisibles(cuentas: { revision: number }): Array<(typeof SECCIONES)[number]> {
  const claves: ClaveSeccion[] = cuentas.revision > 0 ? [...ORDEN_PESTANAS, "revision"] : [...ORDEN_PESTANAS];
  return claves.map((c) => SECCIONES.find((s) => s.clave === c)!);
}

/** Acting on orders needs `orders.cancel`; without it the panel is read-only (S7). */
export function puedeActuar(permisos: readonly string[]): boolean {
  return permisos.includes("orders.cancel");
}

export const AVISO_SOLO_LECTURA = "Solo lectura: pedíle permiso al dueño";

/** Delivery buttons for a ready order: online-paid keeps one "Entregar"; otherwise charge directly (S8). */
export function accionesCobro(online: boolean): Array<{ etiqueta: string; medio: "efectivo" | "transferencia" | undefined }> {
  if (online) return [{ etiqueta: "Entregar", medio: undefined }];
  return [
    { etiqueta: "Cobrar efectivo", medio: "efectivo" },
    { etiqueta: "Cobrar transf.", medio: "transferencia" },
  ];
}

export const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"] as const;
/** Orden de la semana en el formulario: lunes primero. */
export const ORDEN_DIAS = [1, 2, 3, 4, 5, 6, 0] as const;

/** "Recién", "hace 5 min", "hace 1 h 5 min". Nunca negativo. */
export function tiempoTranscurrido(creadoEn: number, ahora: number): string {
  const min = Math.max(0, Math.floor((ahora - creadoEn) / 60_000));
  if (min < 1) return "Recién";
  return haceMinutos(min);
}

/** "Lo antes posible" o la hora de la franja, en la zona del bar. */
export function etiquetaRetiro(p: { loAntesPosible: boolean; retiroEn: number }, zonaHoraria: string): string {
  if (p.loAntesPosible) return "Lo antes posible";
  return new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: zonaHoraria }).format(p.retiroEn);
}

/** Acciones de una tarjeta. Sin permiso (`orders.cancel`) no hay ninguna. */
export function accionesDe(p: { estado: string; revision: boolean }, puedeGestionar: boolean): Accion[] {
  if (!puedeGestionar) return [];
  if (p.estado === "pendiente") return ["aceptar", "rechazar"];
  const acciones: Accion[] = p.estado === "listo" ? ["entregar"] : [];
  if (p.revision) acciones.push("rechazar");
  return acciones;
}

export function agregarFranja(franjas: readonly Franja[], dia: number): Franja[] {
  return [...franjas, { dia, desde: "19:00", hasta: "23:00" }];
}

export function quitarFranja(franjas: readonly Franja[], indice: number): Franja[] {
  return franjas.filter((_, i) => i !== indice);
}

/** Franjas de un día con su posición en la lista completa. */
export function franjasDelDia(franjas: readonly Franja[], dia: number): Array<{ franja: Franja; indice: number }> {
  return franjas.flatMap((franja, indice) => (franja.dia === dia ? [{ franja, indice }] : []));
}

/** Aviso para la franja que cruza la medianoche (`hasta` no es posterior a `desde`). */
export function descripcionFranja(f: Franja): string | null {
  return f.desde !== "" && f.hasta !== "" && f.hasta < f.desde ? "termina al día siguiente" : null;
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const ENTERO = /^\d{1,3}$/;

export type Valores = { horario: Franja[]; preparacionMinutos: number; anticipacionMinutos: number };
export type Conversion = { ok: true; valor: Valores } | { ok: false; mensaje: string };

/** Revisión previa en el cliente; el servidor es la autoridad y su mensaje se muestra tal cual. */
export function convertirFormulario(f: { horario: readonly Franja[]; preparacion: string; anticipacion: string }): Conversion {
  for (const fr of f.horario) {
    if (!HORA.test(fr.desde) || !HORA.test(fr.hasta) || fr.desde === fr.hasta) {
      return { ok: false, mensaje: "Revisá el horario: cada franja necesita horas válidas y distintas." };
    }
  }
  const minutos = (texto: string) => {
    const t = texto.trim();
    const n = ENTERO.test(t) ? Number(t) : NaN;
    return n >= 1 && n <= 240 ? n : null;
  };
  const preparacionMinutos = minutos(f.preparacion);
  const anticipacionMinutos = minutos(f.anticipacion);
  if (preparacionMinutos === null || anticipacionMinutos === null) {
    return { ok: false, mensaje: "Los minutos tienen que ser un número entero entre 1 y 240." };
  }
  return { ok: true, valor: { horario: f.horario.map((x) => ({ ...x })), preparacionMinutos, anticipacionMinutos } };
}

/** Importe en centavos enteros como pesos ("$ 1.800"), igual que el resto del panel. */
export function precioTexto(centavos: number): string {
  return formatearPesos(centavos);
}
