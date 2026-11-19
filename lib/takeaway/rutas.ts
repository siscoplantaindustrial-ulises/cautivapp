/** S15: every take away screen lives under one tab, so the only way to a cart is from there. */
export const RUTA_TAKEAWAY = "/take-away";
export const RUTA_CARRITO = `${RUTA_TAKEAWAY}/carrito`;

export const rutaPlato = (id: string) => `${RUTA_TAKEAWAY}/${encodeURIComponent(id)}`;
export const rutaSeguimiento = (token: string) => `${RUTA_TAKEAWAY}/pedido/${encodeURIComponent(token)}`;
