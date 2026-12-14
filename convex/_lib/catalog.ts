/**
 * Permission catalog and default roles: the matrix of `docs/arquitectura.md`
 * (## Permisos). Paired rows of the matrix are separate permissions.
 */
export const PERMISSIONS = [
  "products.read",
  "products.write",
  "products.availability",
  "orders.read",
  "orders.create",
  "orders.cancel",
  "orders.prepare",
  "tables.open",
  "tables.close",
  "calls.attend",
  "payments.register",
  "payments.refund",
  "payments.void",
  "discounts.apply",
  "discounts.approve",
  "coupons.redeem",
  "cash.open",
  "cash.close",
  "reservations.manage",
  "promos.manage",
  "points.manage",
  "reports.read",
  "audit.read",
  "users.manage",
  "settings.manage",
  // venta-rapida: the bar counter (open/sell/close shifts and read their history).
  "quickSales.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const CATALOG: ReadonlySet<string> = new Set(PERMISSIONS);
export const isPermission = (value: string): value is Permission => CATALOG.has(value);

export type DefaultRole = {
  clave: string;
  nombre: string;
  permisos: readonly Permission[];
  sistema: boolean;
};

/** Order matters only for display. `dueno` is a system role: every permission, not editable. */
export const DEFAULT_ROLES: readonly DefaultRole[] = [
  {
    clave: "mozo",
    nombre: "Mozo",
    sistema: false,
    permisos: [
      "products.read",
      "orders.read",
      "orders.create",
      "tables.open",
      "tables.close",
      "calls.attend",
      "payments.register",
      "discounts.apply",
      "coupons.redeem",
    ],
  },
  {
    clave: "encargado",
    nombre: "Encargado",
    sistema: false,
    permisos: [
      "products.read",
      "products.availability",
      "orders.read",
      "orders.create",
      "orders.cancel",
      "orders.prepare",
      "tables.open",
      "tables.close",
      "calls.attend",
      "payments.register",
      "payments.refund",
      "payments.void",
      "discounts.apply",
      "discounts.approve",
      "coupons.redeem",
      "cash.open",
      "cash.close",
      "reservations.manage",
      "quickSales.manage",
    ],
  },
  {
    clave: "cocina",
    nombre: "Cocina",
    sistema: false,
    permisos: ["products.read", "products.availability", "orders.read", "orders.prepare"],
  },
  { clave: "dueno", nombre: "Dueño", sistema: true, permisos: PERMISSIONS },
];
