/** Reglas puras del panel de viandas (docs/features/viandas.md S2, S5, S11, S12). */

import { fechaDelBar, fechaMasDias, prepararPlato, validarConfigViandas } from "@/convex/_lib/viandas";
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

/** Suma una guarnición si no está vacía ni repetida (sin distinguir mayúsculas). */
export function agregarGuarnicion(guarniciones: readonly string[], texto: string): string[] {
  const t = texto.trim().replace(/\s+/g, " ");
  if (t === "" || guarniciones.some((g) => g.toLowerCase() === t.toLowerCase())) return [...guarniciones];
  return [...guarniciones, t];
}

export function quitarGuarnicion(guarniciones: readonly string[], indice: number): string[] {
  return guarniciones.filter((_, i) => i !== indice);
}

export type ValorConfig = { cierre: string; retiro: Franja };
export type ConversionConfig = { ok: true; valor: ValorConfig } | { ok: false; mensaje: string };

/** Revisión previa en el cliente (S11); el servidor es la autoridad y su mensaje se muestra tal cual. */
export function convertirConfig(f: { cierre: string; desde: string; hasta: string }): ConversionConfig {
  const valor = { cierre: f.cierre, retiro: { desde: f.desde, hasta: f.hasta } };
  const error = validarConfigViandas(valor);
  return error === null ? { ok: true, valor } : { ok: false, mensaje: error };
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

