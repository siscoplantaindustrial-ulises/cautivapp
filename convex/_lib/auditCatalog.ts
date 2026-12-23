import { v, type VLiteral, type VUnion } from "convex/values";

/**
 * Closed catalog of audited actions (docs/features/auditoria.md, §6). Each action
 * declares the entity it acts on and whether `motivo` is mandatory (R3).
 *
 * Only the actions of features that exist today live here; each new feature adds its
 * own (RF1: precios, descuentos, anulaciones, devoluciones, caja, puntos, stock,
 * configuración, aperturas y cierres). Only actions a spec marks with a mandatory
 * motivo set it: pedidos-core R5 (void an item, cancel an order). The mechanism is also
 * tested with a test-only catalog.
 */
export const AUDIT_ENTIDADES = [
  "memberships",
  "roles",
  "customers",
  "users",
  "products",
  "categories",
  "modifierOptions",
  "orders",
  "orderItems",
  "payments",
  "salonSectors",
  "ventaRapidaAtajos",
  "tables",
  "tableSessions",
  "tableAccesses",
  "discounts",
  "configuracion",
  "reservations",
  "promos",
  "viandaPlatos",
  "waiterDevices",
  "waiterRemotes",
  "printDevices",
  "waiterPairings",
] as const;
export type AuditEntidad = (typeof AUDIT_ENTIDADES)[number];

export type AuditActionDef = { entidad: AuditEntidad; motivoObligatorio: boolean };

export const AUDIT_CATALOG = {
  "staff.invite": { entidad: "memberships", motivoObligatorio: false },
  "staff.changeRole": { entidad: "memberships", motivoObligatorio: false },
  "staff.deactivate": { entidad: "memberships", motivoObligatorio: false },
  "staff.reactivate": { entidad: "memberships", motivoObligatorio: false },
  "staff.revokeInvitation": { entidad: "memberships", motivoObligatorio: false },
  "staff.discardInvitation": { entidad: "memberships", motivoObligatorio: false },
  "staff.setExtraPermissions": { entidad: "memberships", motivoObligatorio: false },
  "staff.setSectors": { entidad: "memberships", motivoObligatorio: false },
  "staff.activateInvitation": { entidad: "memberships", motivoObligatorio: false },
  "roles.create": { entidad: "roles", motivoObligatorio: false },
  "roles.update": { entidad: "roles", motivoObligatorio: false },
  "bootstrap.owner": { entidad: "memberships", motivoObligatorio: false },
  "customers.anonymize": { entidad: "customers", motivoObligatorio: false },
  "users.delete": { entidad: "users", motivoObligatorio: false },
  // carta-admin (R3): every price change, single edit or mass increase.
  "products.priceChange": { entidad: "products", motivoObligatorio: false },
  // eliminar-entidades S5/S6: hard or soft delete of a product / category (the row as it was in `antes`).
  "products.delete": { entidad: "products", motivoObligatorio: false },
  "categories.delete": { entidad: "categories", motivoObligatorio: false },
  "modifierOptions.priceChange": { entidad: "modifierOptions", motivoObligatorio: false },
  // Ítem comodín: a charge outside the carta, with a price typed by staff.
  "orderItems.charge": { entidad: "orderItems", motivoObligatorio: false },
  // pedidos-core (R5): voiding and cancelling always carry a motivo.
  "orderItems.void": { entidad: "orderItems", motivoObligatorio: true },
  "orders.cancel": { entidad: "orders", motivoObligatorio: true },
  // blindaje-qa P19: the take away panel accepts a pending order.
  "orders.accept": { entidad: "orders", motivoObligatorio: false },
  // pagos-mercadopago (R5, L4 D3): a payment flagged for review; no user (the system did it).
  "payments.revision": { entidad: "payments", motivoObligatorio: false },
  // pagos-mercadopago (S6, R8): a manual payment (efectivo/transferencia) loaded by staff.
  "payments.register": { entidad: "payments", motivoObligatorio: false },
  // pagos-mercadopago (S7, R7): a total or partial refund, always with a motivo.
  "payments.refund": { entidad: "payments", motivoObligatorio: true },
  // pago-en-mesa S11: a manual table payment annulled by encargado / dueño, always with a motivo.
  "payments.void": { entidad: "payments", motivoObligatorio: true },
  // panel-mobile-y-pagos S2: staff marks a payment under review as solved, always with a motivo.
  "payments.revisionResolve": { entidad: "payments", motivoObligatorio: true },
  // mesas-y-sesiones S1: salon configuration (auditoria RF1: configuración).
  "salonSectors.configure": { entidad: "salonSectors", motivoObligatorio: false },
  "tables.configure": { entidad: "tables", motivoObligatorio: false },
  // eliminar-entidades S5/S6: soft deletes of tables and salon sectors (row as it was in `antes`), hard delete of a gateway.
  "tables.delete": { entidad: "tables", motivoObligatorio: false },
  "salonSectors.delete": { entidad: "salonSectors", motivoObligatorio: false },
  "ventaRapidaAtajos.delete": { entidad: "ventaRapidaAtajos", motivoObligatorio: false },
  "waiterDevices.delete": { entidad: "waiterDevices", motivoObligatorio: false },
  "printDevices.configure": { entidad: "printDevices", motivoObligatorio: false },
  "printDevices.delete": { entidad: "printDevices", motivoObligatorio: false },
  // mesas-y-sesiones: openings and closings (auditoria RF1). R10 demands a motivo only
  // when the table has a pending balance, so the catalog cannot make it mandatory.
  "tables.open": { entidad: "tableSessions", motivoObligatorio: false },
  "tables.close": { entidad: "tableSessions", motivoObligatorio: false },
  "tables.acceptAccess": { entidad: "tableAccesses", motivoObligatorio: false },
  "tables.rejectAccess": { entidad: "tableAccesses", motivoObligatorio: false },
  "tables.revokeAccess": { entidad: "tableAccesses", motivoObligatorio: false },
  // descuentos-puntuales (R1, S3): applying always carries a motivo (and `autorizadoPor`); void, approve
  // and reject (the last two arrive with the per-role limit) carry the motivo the person gives.
  "discounts.apply": { entidad: "discounts", motivoObligatorio: true },
  "discounts.void": { entidad: "discounts", motivoObligatorio: false },
  "discounts.approve": { entidad: "discounts", motivoObligatorio: false },
  "discounts.reject": { entidad: "discounts", motivoObligatorio: false },
  // descuentos-puntuales S10: the per-role discount limit configuration (auditoria RF1: configuración).
  "configuracion.discountLimits": { entidad: "configuracion", motivoObligatorio: false },
  // reservas S2 S6: the franjas and settings, and the staff actions on a reservation (auditoria RF1: configuración).
  "configuracion.reservas": { entidad: "configuracion", motivoObligatorio: false },
  "reservations.create": { entidad: "reservations", motivoObligatorio: false },
  "reservations.arrive": { entidad: "reservations", motivoObligatorio: false },
  "reservations.cancel": { entidad: "reservations", motivoObligatorio: false },
  "reservations.noShow": { entidad: "reservations", motivoObligatorio: false },
  // reservas S6 (T5): a reservation linked to (or taken off) a table session; the reservation itself moves with `reservations.arrive`.
  "tables.linkReservation": { entidad: "tableSessions", motivoObligatorio: false },
  "tables.unlinkReservation": { entidad: "tableSessions", motivoObligatorio: false },
  // reservas S10 (descuentos R6): the host's items at 100 %, one audit row per discount, with a fixed motivo.
  "discounts.host": { entidad: "discounts", motivoObligatorio: false },
  // promos S11 (auditoria RF1: configuración): every create, edit, state change and delete of a promo. `promos.expire` is
  // also written by the system (no actor) when the validity ends.
  "promos.create": { entidad: "promos", motivoObligatorio: false },
  "promos.update": { entidad: "promos", motivoObligatorio: false },
  "promos.activate": { entidad: "promos", motivoObligatorio: false },
  "promos.pause": { entidad: "promos", motivoObligatorio: false },
  "promos.resume": { entidad: "promos", motivoObligatorio: false },
  "promos.expire": { entidad: "promos", motivoObligatorio: false },
  // promos S14 (L10, L11b): a soft delete, with the promo as it was in `antes`.
  "promos.delete": { entidad: "promos", motivoObligatorio: false },
  // panel QA (P15-P18): take away settings and pause, viandas franja/cierre, and a vianda plato price change.
  "configuracion.takeAway": { entidad: "configuracion", motivoObligatorio: false },
  "configuracion.takeAwayPausa": { entidad: "configuracion", motivoObligatorio: false },
  "configuracion.viandas": { entidad: "configuracion", motivoObligatorio: false },
  "viandas.priceChange": { entidad: "viandaPlatos", motivoObligatorio: false },
  "waiterDevices.configure": { entidad: "waiterDevices", motivoObligatorio: false },
  "waiterRemotes.configure": { entidad: "waiterRemotes", motivoObligatorio: false },
  "waiterRemotes.pair": { entidad: "waiterPairings", motivoObligatorio: false },
} as const satisfies Record<string, AuditActionDef>;

export type AuditAccion = keyof typeof AUDIT_CATALOG;
export const AUDIT_ACCIONES = Object.keys(AUDIT_CATALOG) as AuditAccion[];

export const isAuditAccion = (value: string): value is AuditAccion =>
  Object.prototype.hasOwnProperty.call(AUDIT_CATALOG, value);

type Literals<T extends string> = VUnion<T, VLiteral<T, "required">[], "required">;
function literals<T extends string>(values: readonly T[]): Literals<T> {
  return v.union(...(values.map((x) => v.literal(x)) as [VLiteral<T>, VLiteral<T>])) as Literals<T>;
}

export const accionValidator = literals(AUDIT_ACCIONES);
export const entidadValidator = literals(AUDIT_ENTIDADES);
