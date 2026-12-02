import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { encolarAviso } from "./avisos";
import type { Permission } from "./catalog";
import { pedidoCobrado } from "./cobros";
import type { itemsDeSesion } from "./comandas";
import type { LimiteRol } from "./configuracion";
import { effectivePermissions } from "./permissions";
import { subtotalConPromo } from "./pedidos";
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
  aprobarPagado: "No se puede aprobar: lo que alcanza este descuento ya está pagado.",
  aprobarExcede: "No se puede aprobar: el monto supera lo que queda por descontar.",
} as const;

/** What of a discount the split needs: it is also used for one not stored yet or not applied yet. */
type Afectados = Pick<Doc<"discounts">, "tipo" | "valor" | "itemsAfectados">;

type Filas = Awaited<ReturnType<typeof itemsDeSesion>>;

/** The discounts that count in the totals (S2), oldest first: the order they were applied in. */
export async function descuentosAplicados(db: DatabaseReader, sessionId: Id<"tableSessions">) {
  const todos = await db.query("discounts").withIndex("by_session", (q) => q.eq("sessionId", sessionId)).collect();
  return todos.filter((d) => d.estado === "aplicado").sort((a, b) => a._creationTime - b._creationTime);
}

const sobreItems = (d: Afectados, posicion: Map<Id<"orderItems">, number>, filas: Filas): DescuentoSobreItems => ({
  descuento: { tipo: d.tipo, valor: d.valor },
  items: d.itemsAfectados.flatMap((id) => {
    const i = posicion.get(id);
    return i === undefined || filas[i].anulado ? [] : [i];
  }),
});

/** S4 S5: the discount of each row of `filas` (same positions), whole cents, never above its subtotal. promos S4: the base is the price WITH promo (the staff discount goes over it). */
export function descuentoPorItem(descuentos: readonly Afectados[], filas: Filas): number[] {
  const posicion = new Map(filas.map((f, i) => [f.item._id, i]));
  return repartirDescuentos(
    filas.map((f) => (f.anulado ? 0 : subtotalConPromo(f.item))),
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

/**
 * S10 R2: what a discount that is not applied yet would take off the bill now, after the `aplicados`
 * ones, over the affected items that are still unpaid and not voided; `disponible` is what those
 * items still have. `conflicto` is why it can not be applied now (`aprobar` re-validates with it): an
 * affected item got paid, nothing is left, or a monto no longer fits. Then `monto` is 0.
 * reservas S12: for a whole-bill discount (`alcance` "sesion") the items already at net 0 (100 % discounted since it
 * was loaded) are left out; `itemsAfectados` of the result is the list it would be frozen with.
 */
export function evaluarDescuento(
  d: Afectados & { alcance?: Doc<"discounts">["alcance"] },
  filas: Filas,
  cobrados: ReadonlySet<Id<"orders">>,
  aplicados: readonly Doc<"discounts">[],
): { monto: number; disponible: number; conflicto: string | null; itemsAfectados: Id<"orderItems">[] } {
  const yaDescontado = descuentoPorItem(aplicados, filas);
  const vivos = filas.flatMap((f, i) =>
    !f.anulado && d.itemsAfectados.includes(f.item._id) && !(d.alcance === "sesion" && subtotalConPromo(f.item) - yaDescontado[i] <= 0) ? [i] : [],
  );
  const disponible = vivos.reduce((a, i) => a + subtotalConPromo(filas[i].item) - yaDescontado[i], 0);
  let conflicto: string | null = null;
  if (vivos.some((i) => cobrados.has(filas[i].order._id))) conflicto = DESCUENTOS_MSG.aprobarPagado;
  else if (disponible <= 0) conflicto = DESCUENTOS_MSG.nadaPendiente;
  else if (d.tipo === "monto" && d.valor > disponible) conflicto = DESCUENTOS_MSG.aprobarExcede;
  const suma = (xs: readonly Afectados[]) => descuentoPorItem(xs, filas).reduce((a, b) => a + b, 0);
  const vigente: Afectados = { ...d, itemsAfectados: vivos.map((i) => filas[i].item._id) };
  return { monto: conflicto === null ? suma([...aplicados, vigente]) - suma(aplicados) : 0, disponible, conflicto, itemsAfectados: vigente.itemsAfectados };
}

/** S10 R2: whether the discount (its percentage of what it affects, or its `monto`) is over the role's limit. */
export function superaLimite(limite: LimiteRol | undefined, d: Pick<Afectados, "tipo" | "valor">, monto: number, disponible: number): boolean {
  if (limite === undefined) return false;
  // Percentage of what it affects: a monto is compared as valor / disponible (cross-multiplied: no float error).
  const sobrePorcentaje =
    limite.porcentajeMax !== undefined &&
    (d.tipo === "porcentaje" ? d.valor > limite.porcentajeMax : d.valor * 100 > limite.porcentajeMax * disponible);
  return sobrePorcentaje || (limite.montoMax !== undefined && monto > limite.montoMax);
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
export async function duenos(ctx: { db: DatabaseReader }) {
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

/**
 * S10 S8: a discount went over its limit and waits for approval. It goes to every active user
 * with `discounts.approve` (the owners included: this is their aviso for this discount, so the
 * owner aviso of `avisarDescuento` is not sent for it, nor when it is approved). Same R5: no amount.
 */
export async function avisarPendiente(ctx: MutationCtx, descuento: Pick<Doc<"discounts">, "_id" | "alcance">, mesaNumero: number) {
  await encolarAviso(
    ctx,
    {
      clave: `descuento.pendiente:${descuento._id}`,
      titulo: "Descuento para aprobar",
      cuerpo: `Mesa ${mesaNumero} · Descuento sobre ${descuento.alcance === "sesion" ? "la cuenta" : "un ítem"}`,
      url: "/panel/descuentos",
    },
    await usuariosConPermiso(ctx, "discounts.approve"),
  );
}
