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

/** Productos a mostrar: los de la categoría elegida o, sin elegir (`null`), toda la carta en orden. */
export function productosVisibles(carta: readonly CategoriaCarta[], categoryId: string | null): TarjetaProducto[] {
  return carta.flatMap((c, tono) =>
    categoryId === null || categoryId === c.categoryId
      ? c.productos.map((p) => ({ ...p, categoria: c.nombre, tono }))
      : [],
  );
}

/** Unidades en el ticket por producto, para el contador de cada tarjeta. */
export function cantidadesPorProducto(lineas: readonly { productId: string; cantidad: number }[]): Record<string, number> {
  return Object.fromEntries(lineas.map((l) => [l.productId, l.cantidad]));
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
