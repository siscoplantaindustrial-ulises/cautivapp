/** Reglas puras del panel de viandas (docs/features/viandas.md S2, S5, S11, S12). */

import { fechaDelBar, fechaMasDias, prepararPlato, validarDia } from "@/convex/_lib/viandas";
import { centavosATexto, formatearPesos, parsearPesos } from "@/lib/carta/dinero";

export type Franja = { desde: string; hasta: string };
export type Accion = "listo" | "entregar" | "cancelar";

export { centavosATexto };

/** Importe en centavos enteros como pesos ("$ 1.800"). */
export function precioTexto(centavos: number): string {
  return formatearPesos(centavos);
}

/** Día de hoy del bar ("YYYY-MM-DD"), en su zona horaria. */
export function hoyDelBar(ms: number, zona: string): string {
  return fechaDelBar(ms, zona);
}

export function moverFecha(fecha: string, dias: number): string {
  return fechaMasDias(fecha, dias);
}

/** Los días pasados son de solo lectura (el servidor los rechaza igual). */
export function esEditable(fecha: string, hoy: string): boolean {
  return fecha >= hoy;
}

/** Acciones de un pedido según su estado y los permisos del usuario (S12). */
export function accionesDe(estado: string, permisos: readonly string[]): Accion[] {
  const prepara = permisos.includes("orders.prepare");
  const cancela = permisos.includes("orders.cancel");
  const acciones: Accion[] = [];
  if (estado === "aceptado") {
    if (prepara) acciones.push("listo");
    if (cancela) acciones.push("cancelar");
  } else if (estado === "listo" && cancela) {
    acciones.push("entregar");
  }
  return acciones;
}

export function etiquetaFranja(f: Franja): string {
  return `${f.desde}–${f.hasta}`;
}

/** Agrupa por franja de retiro (la lista ya viene ordenada); conserva el orden de aparición. */
export function agruparPorFranja<T extends { franja: Franja }>(pedidos: readonly T[]): Array<{ etiqueta: string; pedidos: T[] }> {
  const grupos: Array<{ etiqueta: string; pedidos: T[] }> = [];
  for (const p of pedidos) {
    const etiqueta = etiquetaFranja(p.franja);
    const g = grupos.find((x) => x.etiqueta === etiqueta);
    if (g) g.pedidos.push(p);
    else grupos.push({ etiqueta, pedidos: [p] });
  }
  return grupos;
}

/** Franja nueva: empieza donde terminó la última (o 12:00) y dura una hora. */
export function agregarFranja(franjas: readonly Franja[]): Franja[] {
  const ultima = franjas.at(-1);
  const h = ultima ? Math.min(Number(ultima.hasta.slice(0, 2)) || 12, 22) : 12;
  const hh = (n: number) => `${String(n).padStart(2, "0")}:00`;
  return [...franjas, { desde: hh(h), hasta: hh(h + 1) }];
}

export function quitarFranja(franjas: readonly Franja[], indice: number): Franja[] {
  return franjas.filter((_, i) => i !== indice);
}

/** Suma una guarnición si no está vacía ni repetida (sin distinguir mayúsculas). */
export function agregarGuarnicion(guarniciones: readonly string[], texto: string): string[] {
  const t = texto.trim().replace(/\s+/g, " ");
  if (t === "" || guarniciones.some((g) => g.toLowerCase() === t.toLowerCase())) return [...guarniciones];
  return [...guarniciones, t];
}

export function quitarGuarnicion(guarniciones: readonly string[], indice: number): string[] {
  return guarniciones.filter((_, i) => i !== indice);
}

export type ConversionDia = { ok: true; valor: { cierre: string; franjas: Franja[] } } | { ok: false; mensaje: string };

/** Revisión previa en el cliente (S11); el servidor es la autoridad y su mensaje se muestra tal cual. */
export function convertirDia(f: { cierre: string; franjas: readonly Franja[] }): ConversionDia {
  const franjas = f.franjas.map(({ desde, hasta }) => ({ desde, hasta }));
  const error = validarDia({ cierre: f.cierre, franjas });
  if (error !== null) return { ok: false, mensaje: error };
  return { ok: true, valor: { cierre: f.cierre, franjas } };
}

export type ValorPlato = { nombre: string; descripcion?: string; precio: number; cupo: number; guarniciones: string[] };
export type ConversionPlato = { ok: true; valor: ValorPlato } | { ok: false; mensaje: string };

/** Formulario del plato (precio en pesos, cupo en texto) → valores para el servidor (precio en centavos). */
export function convertirPlato(f: {
  nombre: string;
  descripcion: string;
  precio: string;
  cupo: string;
  guarniciones: readonly string[];
}): ConversionPlato {
  const precio = parsearPesos(f.precio);
  const cupoTexto = f.cupo.trim();
  const cupo = /^\d{1,6}$/.test(cupoTexto) ? Number(cupoTexto) : NaN;
  const r = prepararPlato({
    nombre: f.nombre,
    descripcion: f.descripcion,
    precio: precio ?? 0,
    cupo,
    guarniciones: [...f.guarniciones],
  });
  if ("error" in r) return { ok: false, mensaje: r.error };
  const { descripcion, ...resto } = r.plato;
  return { ok: true, valor: { ...resto, ...(descripcion ? { descripcion } : {}) } };
}

