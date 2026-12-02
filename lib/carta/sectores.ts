/** S11: un producto sin sector va a la pantalla de barra por defecto; la carta del panel lo marca. */
export function sinSector(producto: { sectores: readonly unknown[] }): boolean {
  return producto.sectores.length === 0;
}
