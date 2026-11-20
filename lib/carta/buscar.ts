/** Lowercase, accent-free form used to compare names (`Ñoquis` → `noquis`). */
export function normalizarBusqueda(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim();
}

/** Products whose name contains the query (case/accent-insensitive); a blank query keeps all. */
export function buscarProductos<T extends { nombre: string }>(productos: readonly T[], consulta: string): T[] {
  const q = normalizarBusqueda(consulta);
  if (q === "") return [...productos];
  return productos.filter((p) => normalizarBusqueda(p.nombre).includes(q));
}

/** Categories that have at least one of the given (already filtered) products, in their order. */
export function categoriasConResultados<C extends { _id: string }>(
  categorias: readonly C[],
  productos: readonly { categoryId: string }[],
): C[] {
  const con = new Set(productos.map((p) => p.categoryId));
  return categorias.filter((c) => con.has(c._id));
}
