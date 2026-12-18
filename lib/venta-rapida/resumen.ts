import { formatearPesos } from "@/lib/carta/dinero";

interface Producto {
  _id: string;
  nombre: string;
  precio: number;
  fotoUrl: string | null;
  disponible: boolean;
}
export interface CategoriaCarta {
  categoryId: string;
  nombre: string;
  productos: Producto[];
}
export interface TarjetaProducto extends Producto {
  /** Atajo de venta rápida (T7): se suma con `agregarAtajo`, no con `agregar`. */
  atajo?: true;
  categoria: string;
  /** Posición de la categoría en la carta: define el color del borde. */
  tono: number;
}

/** Reemplaza `{clave}` por su valor en un texto del bar. */
export function rellenar(texto: string, valores: Record<string, string | number>): string {
  return texto.replace(/\{(\w+)\}/g, (_, k: string) => String(valores[k] ?? ""));
}

/** "1 ítem" / "3 ítems". */
export function textoItems(n: number, t: { uno: string; otros: string }): string {
  return rellenar(n === 1 ? t.uno : t.otros, { n });
}

/** Valor de filtro que elige solo el grupo de atajos. */
export const FILTRO_ATAJOS = "atajos";

/** Atajos activos como tarjetas de la grilla: van primero, con la categoría "Atajos". */
export function tarjetasAtajos(atajos: readonly { _id: string; nombre: string; precio: number }[], categoria: string): TarjetaProducto[] {
  return atajos.map((a) => ({ _id: a._id, nombre: a.nombre, precio: a.precio, fotoUrl: null, disponible: true, categoria, tono: 0, atajo: true }));
}

const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

/** Las cervezas se muestran en tarjeta vertical con la foto de la carta (sin distinguir mayúsculas ni tildes). */
export function esCategoriaConFoto(nombre: string): boolean {
  return normalizar(nombre) === "cervezas";
}

/** Deja solo las categorías permitidas (sin distinguir mayúsculas ni tildes), conservando el orden de la carta. */
export function soloCategorias(carta: readonly CategoriaCarta[], nombres: readonly string[]): CategoriaCarta[] {
  const permitidas = new Set(nombres.map(normalizar));
  return carta.filter((c) => permitidas.has(normalizar(c.nombre)));
}

/** Productos a mostrar: los de la categoría elegida o, sin elegir (`null`), toda la carta en orden. */
export function productosVisibles(carta: readonly CategoriaCarta[], categoryId: string | null): TarjetaProducto[] {
  return carta.flatMap((c, tono) =>
    categoryId === null || categoryId === c.categoryId
      ? c.productos.map((p) => ({ ...p, categoria: c.nombre, tono }))
      : [],
  );
}

/** Unidades en el ticket por producto, para el contador de cada tarjeta. */
export function cantidadesPorProducto(lineas: readonly { productId?: string; atajoId?: string; cantidad: number }[]): Record<string, number> {
  return Object.fromEntries(lineas.map((l) => [(l.productId ?? l.atajoId)!, l.cantidad]));
}

/** Texto para el lector de pantalla al sumar: lo sumado y cómo queda el total. */
export function anuncioSuma(
  t: { suma: string },
  items: { uno: string; otros: string },
  producto: { nombre: string; precio: number },
  turno: { total: number; cantidadItems: number },
): string {
  return rellenar(t.suma, {
    nombre: producto.nombre,
    precio: formatearPesos(producto.precio),
    total: formatearPesos(turno.total + producto.precio),
    items: textoItems(turno.cantidadItems + 1, items),
  });
}
