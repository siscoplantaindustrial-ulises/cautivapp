import { makeFunctionReference } from "convex/server";
import { expect } from "vitest";
import type { Doc, Id } from "../_generated/dataModel";
import { expectError, setup, type Fixture } from "./access.fixture";
import { cartaDePrueba, type Carta } from "./orders.helper";

/** descuentos-puntuales T1: shared setup of the discounts tests, through the public API only. */
type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);

export type ItemCuenta = { anulado: boolean; subtotal?: number; descuento?: number; pagado?: boolean };
export type Cuenta = {
  items: ItemCuenta[];
  consumo: number;
  descuentos: number;
  pagado: number;
  enProceso: number;
  saldo: number;
};
export type DescuentoVista = {
  _id: Id<"discounts">;
  alcance: "sesion" | "item";
  itemId: Id<"orderItems"> | null;
  itemNombre: string | null;
  tipo: "porcentaje" | "monto";
  valor: number;
  motivo: string;
  estado: "aplicado" | "pendiente_aprobacion" | "rechazado" | "anulado";
  monto: number;
  aplicadoPor: { _id: Id<"users">; nombre: string } | null;
  autorizadoPor: { _id: Id<"users">; nombre: string } | null;
  creadoEn: number;
  anulable: boolean;
};

export type Pendiente = {
  _id: Id<"discounts">;
  mesaNumero: number;
  alcance: "sesion" | "item";
  itemNombre: string | null;
  tipo: "porcentaje" | "monto";
  valor: number;
  monto: number;
  motivo: string;
  aplicadoPor: { _id: Id<"users">; nombre: string } | null;
  autorizadoPor: { _id: Id<"users">; nombre: string } | null;
  creadoEn: number;
  aprobable: boolean;
  conflicto: string | null;
};
export type LimitesVista = {
  activo: boolean;
  roles: { rol: string; nombre: string; porcentajeMax: number | null; montoMax: number | null }[];
};

export const api = {
  crearMesas: mut<{ ids: Id<"tables">[] }>("salon:crearMesas"),
  abrir: mut<{ sessionId: Id<"tableSessions"> }>("mesas:abrir"),
  cerrar: mut("mesas:cerrar"),
  enviar: mut<{ id: Id<"orders"> }>("comandas:enviar"),
  cobrar: mut<{ pagos: number; total: number }>("comandas:cobrar"),
  cuentaMozo: qry<Cuenta | null>("comandas:cuenta"),
  cuentaComensal: qry<Cuenta | null>("mesas:cuenta"),
  obtener: qry<{ totales: Record<string, number> }>("orders:obtener"),
  anularItem: mut("orders:anularItem"),
  aplicar: mut<{ id: Id<"discounts"> }>("descuentos:aplicar"),
  anular: mut("descuentos:anular"),
  deSesion: qry<DescuentoVista[]>("descuentos:deSesion"),
  pendientes: qry<Pendiente[]>("descuentos:pendientes"),
  aprobar: mut("descuentos:aprobar"),
  rechazar: mut("descuentos:rechazar"),
  limites: qry<LimitesVista>("configuracion:limitesDescuento"),
  guardarLimites: mut("configuracion:guardarLimitesDescuento"),
  autorizadores: qry<{ _id: Id<"users">; nombre: string }[]>("descuentos:autorizadores"),
};

/** Flan 3.000 · Agua 1.500 · Milanesa jugosa + queso 9.000 (x2 = 18.000), in cents. */
export async function salon() {
  const f = await setup();
  const c = await cartaDePrueba(f);
  const { ids } = await f.as("dueno").mutation(api.crearMesas, { numeros: [3, 5] });
  const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: ids[0], comensales: 30 });
  return { f, c, mesa3: ids[0], mesa5: ids[1], sessionId };
}

let n = 0;
export const clave = () => `desc-${String(++n).padStart(8, "0")}-abcdefgh`;
export const enviar = async (f: Fixture, mesaId: Id<"tables">, items: Args[]) =>
  (await f.as("mozo").mutation(api.enviar, { mesaId, clave: clave(), items })).id;
export const flan = (c: Carta, cantidad = 1) => ({ productId: c.flan, opciones: [], cantidad });
export const agua = (c: Carta) => ({ productId: c.agua, opciones: [], cantidad: 1 });
export const milanesa = (c: Carta) => ({ productId: c.milanesa, opciones: [c.jugosa, c.queso], cantidad: 2 });

export const cuenta = async (f: Fixture, mesaId: Id<"tables">) => (await f.as("mozo").query(api.cuentaMozo, { mesaId }))!;
export const identidad = (b: Cuenta) => expect(b.consumo - b.descuentos).toBe(b.pagado + b.enProceso + b.saldo);
export const itemsDe = (f: Fixture, orderId: Id<"orders">) =>
  f.t.run(async (ctx) => (await ctx.db.query("orderItems").collect()).filter((i) => i.orderId === orderId));
export const pagarPedido = (f: Fixture, orderId: Id<"orders">, monto: number) =>
  f.t.run((ctx) =>
    ctx.db.insert("payments", {
      orderId,
      monto,
      moneda: "ARS",
      medio: "efectivo",
      estado: "approved",
      idempotencyKey: `k-${Math.random()}`,
      registradoPor: f.users.mozo,
      creadoEn: 1,
      actualizadoEn: 1,
    }),
  );

/** Every observable table a discount can touch: to prove a rejection changed nothing. */
export const estado = (f: Fixture) =>
  f.t.run(async (ctx) => ({
    discounts: await ctx.db.query("discounts").collect(),
    auditLog: await ctx.db.query("auditLog").collect(),
    notificationDeliveries: await ctx.db.query("notificationDeliveries").collect(),
    payments: await ctx.db.query("payments").collect(),
    orderItems: await ctx.db.query("orderItems").collect(),
  }));
export const descuentosDe = (f: Fixture): Promise<Doc<"discounts">[]> => f.t.run((ctx) => ctx.db.query("discounts").collect());
export const auditDe = (f: Fixture, accion: string) =>
  f.t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).filter((r) => r.accion === accion));

export async function rechazado(f: Fixture, call: () => Promise<unknown>, code: string, message?: string) {
  const antes = await estado(f);
  await expectError(call(), code, message);
  expect(await estado(f)).toEqual(antes);
}

export const base = (mesaId: Id<"tables">, autorizadoPor: Id<"users">, extra: Args = {}): Args => ({
  mesaId,
  clave: clave(),
  alcance: "sesion",
  tipo: "porcentaje",
  valor: 15,
  motivo: "Familia del dueño",
  autorizadoPor,
  ...extra,
});
