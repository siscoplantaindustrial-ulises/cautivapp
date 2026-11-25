import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { encolarAviso } from "./avisos";
import type { Permission } from "./catalog";
import { pedidoCobrado } from "./cobros";
import type { itemsDeSesion } from "./comandas";
import { effectivePermissions } from "./permissions";
import { subtotal } from "./pedidos";
import { repartirDescuentos, type DescuentoSobreItems } from "./totales";

/**
 * descuentos-puntuales (docs/features/descuentos-puntuales.md): shared helpers of the
 * discounts of a table session. Only `aplicado` discounts count (S2); the money of each item is
 * computed here from `tipo`/`valor` and `itemsAfectados`, never stored (S5).
 */

export const DESCUENTOS_MSG = {
  clave: "La clave de envío no es válida.",
  claveUsada: "Esa clave de envío ya se usó en otra mesa.",
  alcance: "Elegí si el descuento es sobre la cuenta o sobre un ítem.",
  porcentaje: "El porcentaje tiene que estar entre 1 y 100.",
  monto: "El monto tiene que ser un importe entero mayor a 0.",
  montoExcede: "El monto no puede superar lo que se descuenta.",
  motivo: "Indicá el motivo del descuento.",
  autorizador: "Elegí a alguien que pueda autorizar descuentos.",
  itemPagado: "Ese ítem ya está pagado: no se le puede aplicar un descuento.",
  itemAnulado: "Ese ítem está anulado.",
  nadaPendiente: "No hay nada pendiente de pago para descontar.",
  anularPagado: "No se puede anular: lo que alcanza este descuento ya está pagado.",
} as const;

type Filas = Awaited<ReturnType<typeof itemsDeSesion>>;

/** The discounts that count in the totals (S2), oldest first: the order they were applied in. */
export async function descuentosAplicados(db: DatabaseReader, sessionId: Id<"tableSessions">) {
  const todos = await db.query("discounts").withIndex("by_session", (q) => q.eq("sessionId", sessionId)).collect();
  return todos.filter((d) => d.estado === "aplicado").sort((a, b) => a._creationTime - b._creationTime);
}

const sobreItems = (d: Doc<"discounts">, posicion: Map<Id<"orderItems">, number>, filas: Filas): DescuentoSobreItems => ({
  descuento: { tipo: d.tipo, valor: d.valor },
  items: d.itemsAfectados.flatMap((id) => {
    const i = posicion.get(id);
    return i === undefined || filas[i].anulado ? [] : [i];
  }),
});

/** S4 S5: the discount of each row of `filas` (same positions), whole cents, never above its subtotal. */
export function descuentoPorItem(descuentos: readonly Doc<"discounts">[], filas: Filas): number[] {
  const posicion = new Map(filas.map((f, i) => [f.item._id, i]));
  return repartirDescuentos(
    filas.map((f) => (f.anulado ? 0 : subtotal(f.item))),
    descuentos.map((d) => sobreItems(d, posicion, filas)),
  );
}

/** Effective amount of each discount (same order): what it adds to the discount of the items, after the earlier ones. */
export function montosDeDescuentos(descuentos: readonly Doc<"discounts">[], filas: Filas): number[] {
  const total = (hasta: number) => descuentoPorItem(descuentos.slice(0, hasta), filas).reduce((a, b) => a + b, 0);
  let anterior = 0;
  return descuentos.map((_, k) => {
    const acumulado = total(k + 1);
    const monto = acumulado - anterior;
    anterior = acumulado;
    return monto;
  });
}

/** What the discounts of the session take off one order (a mesa order of an open or closed session). */
export async function descuentoDelPedido(
  db: DatabaseReader,
  order: Pick<Doc<"orders">, "_id" | "sessionId">,
  filas: Filas,
): Promise<number> {
  if (order.sessionId === undefined) return 0;
  const porItem = descuentoPorItem(await descuentosAplicados(db, order.sessionId), filas);
  return filas.reduce((a, f, i) => (f.order._id === order._id ? a + porItem[i] : a), 0);
}

/** R3 (S4): the orders of `filas` with money collected; their items are paid and can not be discounted. */
export async function pedidosCobrados(db: DatabaseReader, filas: Filas): Promise<Set<Id<"orders">>> {
  const cobrados = new Set<Id<"orders">>();
  const vistos = new Set<Id<"orders">>();
  for (const { order } of filas) {
    if (vistos.has(order._id)) continue;
    vistos.add(order._id);
    if (await pedidoCobrado({ db }, order)) cobrados.add(order._id);
  }
  return cobrados;
}

/** S3 L3: active members whose effective permissions include `permiso` (same pattern as `atiendenLlamados`). */
export async function usuariosConPermiso(ctx: { db: DatabaseReader }, permiso: Permission) {
  const users: Id<"users">[] = [];
  for (const m of await ctx.db.query("memberships").collect()) {
    if (m.estado !== "activa" || m.userId === undefined) continue;
    const role = await ctx.db.get(m.roleId);
    if (role !== null && effectivePermissions(role, m).has(permiso)) users.push(m.userId);
  }
  return users;
}

/** S8: active members with the `dueno` role. */
async function duenos(ctx: { db: DatabaseReader }) {
  const users: Id<"users">[] = [];
  for (const m of await ctx.db.query("memberships").collect()) {
    if (m.estado !== "activa" || m.userId === undefined) continue;
    const role = await ctx.db.get(m.roleId);
    if (role?.clave === "dueno") users.push(m.userId);
  }
  return users;
}

/**
 * S8: push to the owners for each discount loaded. R5 of avisos: place and scope only, never
 * the amount, the motivo or the authorizer. One discount = one clave, so a retry never repeats it.
 */
export async function avisarDescuento(
  ctx: MutationCtx,
  descuento: Pick<Doc<"discounts">, "_id" | "alcance">,
  mesaNumero: number,
) {
  await encolarAviso(
    ctx,
    {
      clave: `descuento.aplicado:${descuento._id}`,
      titulo: "Descuento cargado",
      cuerpo: `Mesa ${mesaNumero} · Descuento sobre ${descuento.alcance === "sesion" ? "la cuenta" : "un ítem"}`,
      url: "/panel/auditoria",
    },
    await duenos(ctx),
  );
}
