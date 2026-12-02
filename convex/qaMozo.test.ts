// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { expectError, MSG as ACCESS_MSG, type Fixture } from "./_test/access.fixture";
import { agua, api as d, base, clave, cuenta, enviar, flan, identidad, itemsDe, milanesa, pagarPedido, salon } from "./_test/descuentos.helper";
import { AHORA, RESERVA, configurar, panel } from "./_test/reservas.helper";

/**
 * blindaje-qa T2 (S1 S2 S3 S5): the MOZO (waiter) QA pass. Every option the waiter has (Mis mesas, Mesa,
 * comandas, items, descuentos, cobros, llamados, reservas, personas) plus "anti-tontos" abuse cases.
 * The former `BUG: ...` tests (RED in phase 1) now assert the fixed behavior (T5a).
 */

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);

type Estado = { saldo: number; disponible: number; reservado: number; enProceso: number; pagada: boolean; division: { partes: number; pagadas: number; enCurso: number; faltan: number } | null; comensales: number };
type Cobro = { pagoId: Id<"payments">; monto: number; propina: number; total: number };
type MesaSalon = {
  _id: Id<"tables">;
  numero: number;
  activa: boolean;
  estado: "libre" | "ocupada";
  sesion: { _id: Id<"tableSessions">; comensales: number; dispositivos: number; pendientes: number; listos: number; llamados: number } | null;
};
type MesaVista = { mesa: { numero: number }; sesion: { _id: Id<"tableSessions"> } | null; items: Record<string, unknown>[] } | null;

const api = {
  ...d,
  salonMesas: qry<MesaSalon[]>("salon:mesas"),
  salonSectores: qry<unknown[]>("salon:sectores"),
  crearSector: mut("salon:crearSector"),
  setMesaActiva: mut("salon:setMesaActiva"),
  actualizarMesa: mut("salon:actualizarMesa"),
  cambiarComensales: mut<{ comensales: number }>("mesas:cambiarComensales"),
  dispositivos: qry<{ _id: Id<"tableAccesses">; estado: string }[]>("mesas:dispositivos"),
  solicitudes: qry<{ _id: Id<"tableAccesses"> }[]>("mesas:solicitudes"),
  solicitar: mut<{ ok: boolean; token: string }>("mesas:solicitar"),
  aceptar: mut("mesas:aceptar"),
  rechazarAcceso: mut("mesas:rechazar"),
  revocar: mut("mesas:revocar"),
  estadoAcceso: qry<{ estado: string } | null>("mesas:estadoAcceso"),
  cuentaMesas: qry<unknown>("mesas:cuenta"),
  mesaVista: qry<MesaVista>("comandas:mesa"),
  cobrarViejo: mut<{ pagos: number; total: number }>("comandas:cobrar"),
  prepararItem: mut("orders:prepararItem"),
  entregarItem: mut("orders:entregarItem"),
  atenderPedido: mut("orders:atenderPedido"),
  cancelarPedidoOrden: mut("orders:cancelar"),
  obtener: qry<{ totales: Record<string, number>; items: { _id: Id<"orderItems">; estadoPreparacion: string }[]; estado: string }>("orders:obtener"),
  cola: qry<{ pedidos: { _id: Id<"orders"> }[] }>("cocina:cola"),
  listos: qry<{ _id: Id<"orders"> }[]>("cocina:listosParaEntregar"),
  cotizarMesa: qry<{ monto: number; propina: number; total: number } | null>("pagosMesa:cotizarMesa"),
  estadoDeMesa: qry<(Estado & { pedidos: { _id: Id<"payments"> }[] }) | null>("pagosMesa:estadoDeMesa"),
  cobrosDeMesa: qry<{ _id: Id<"payments">; estado: string; monto: number; propina: number; medio: string }[] | null>("pagosMesa:cobrosDeMesa"),
  dividirMesa: mut<{ partes: number }>("pagosMesa:dividirMesa"),
  cobrarManual: mut<Cobro>("pagosMesa:cobrarManual"),
  anularCobro: mut<{ yaAnulado: boolean }>("pagosMesa:anular"),
  pedirPago: mut<{ ok: boolean; pagoId: Id<"payments"> }>("pagosMesa:pedirPago"),
  confirmarPedido: mut<{ yaCobrado: boolean }>("pagosMesa:confirmarPedido"),
  cancelarPedido: mut<{ yaCancelado: boolean }>("pagosMesa:cancelarPedido"),
  voyMesa: mut<{ atendidos: number }>("llamados:voyMesa"),
  llamar: mut<{ ok: boolean; id?: Id<"waiterCalls"> }>("llamados:crear"),
  propios: qry<{ estado: string }[] | null>("llamados:propios"),
  personaCrear: mut<{ id: Id<"sessionPersons"> }>("personas:crear"),
  personaAsignar: mut("personas:asignar"),
  delDia: qry<{ id: Id<"reservations"> }[]>("reservasMesa:delDia"),
  asociar: mut("reservasMesa:asociar"),
  desasociar: mut("reservasMesa:desasociar"),
  anfitrion: qry<{ items: { itemId: Id<"orderItems">; elegible: boolean }[] }>("descuentos:anfitrion"),
  aplicarAnfitrion: mut<{ ids: Id<"discounts">[] }>("descuentos:aplicarAnfitrion"),
  devolver: mut("devoluciones:devolver"),
  guardarLimites: mut("configuracion:guardarLimitesDescuento"),
  crearMesasDueno: mut("salon:crearMesas"),
  prefs: qry<unknown>("avisos:preferencias"),
};

const MSG = {
  noPermission: ACCESS_MSG.noPermission,
  comensales: "La cantidad de comensales tiene que ser un entero entre 1 y 50.",
  yaAbierta: "La mesa ya está abierta.",
  inactiva: "La mesa no está activa.",
  sinSesion: "La mesa no está abierta.",
  cerrada: "La mesa ya está cerrada.",
  saldo: "La mesa tiene saldo pendiente: indicá el motivo para cerrarla.",
  cierreEnCurso: "La mesa tiene un pago en curso: esperá a que se resuelva antes de cerrarla.",
  noPendiente: "Ese pedido ya no está pendiente.",
  accesoInactivo: "Ese acceso ya no está activo.",
  clave: "La clave de envío no es válida.",
  claveUsada: "Esa clave de envío ya se usó en otra mesa.",
  sinItems: "El pedido tiene que tener al menos un ítem.",
  cantidad: "La cantidad tiene que ser un número entero de 1 a 99.",
  notas: "Las notas tienen hasta 140 caracteres.",
  agotado: (n: string) => `"${n}" está agotado.`,
  incompleto: (n: string) => `Faltan elegir variantes de "${n}".`,
  motivoAnular: "Indicá el motivo.",
  cobradoAnular: "Registrá la devolución antes de anular un ítem cobrado.",
  porcentaje: "El porcentaje tiene que estar entre 1 y 100.",
  monto: "El monto tiene que ser un importe entero mayor a 0.",
  montoExcede: "El monto no puede superar lo que se descuenta.",
  motivoDesc: "Indicá el motivo del descuento.",
  autorizador: "Elegí a alguien que pueda autorizar descuentos.",
  alcance: "Elegí si el descuento es sobre la cuenta o sobre un ítem.",
  itemPagado: "Ese ítem ya está pagado: no se le puede aplicar un descuento.",
  itemAnulado: "Ese ítem está anulado.",
  nadaPendiente: "No hay nada pendiente de pago para descontar.",
  anularPagado: "No se puede anular: lo que alcanza este descuento ya está pagado.",
  descEnCurso: "La mesa tiene un pago en curso: esperá a que se resuelva antes de modificar descuentos.",
  sinSaldo: "La mesa no tiene saldo para cobrar.",
  sinSaldoDisp: "La mesa no tiene saldo disponible para pagar.",
  montoPago: "El monto tiene que ser mayor a cero.",
  superaSaldo: (m: string) => `El monto no puede superar el saldo disponible (${m}).`,
  propinaNeg: "La propina no puede ser negativa.",
  propinaInv: "La propina tiene que ser un monto válido.",
  propinaMax: "La propina no puede superar el 100 % del monto.",
  clavePago: "La clave de pago no es válida.",
  partes: "Los participantes tienen que ser entre 2 y 30.",
  sinDivision: "La mesa no está dividida en partes.",
  divisionFija: "La mesa ya empezó a pagarse por partes: no se puede cambiar la división.",
  partesAgotadas: "Ya se pagaron, o están en curso, todas las partes de la mesa.",
  enProceso: "La mesa tiene un pago en proceso: esperá a que se resuelva antes de cobrar.",
  anulMotivo: "Indicá el motivo de la anulación.",
  anulMotivoMax: "El motivo no puede superar los 500 caracteres.",
  repetido: "Cada ítem puede aparecer una sola vez en la selección.",
  fraccion: "La fracción tiene que ser un ítem entero o de 1/2 a 1/10.",
  ajeno: "Ese ítem no es de esta mesa.",
  tomados: "Alguien más ya eligió o pagó algunos de esos ítems. Sacalos de la selección y volvé a probar.",
  sinPersona: "Elegí a quién le querés pagar.",
  personaVacio: "El nombre no puede estar vacío.",
  personaLargo: "El nombre tiene hasta 30 caracteres.",
  personaRepetida: "Ya hay alguien con ese nombre en la mesa.",
  personaAjena: "Esa persona no es de esta mesa.",
  yaCancelado: "El pedido de pago ya fue cancelado.",
  yaCobradoPedido: "El pedido de pago ya fue cobrado: no se puede cancelar.",
  anfSinReserva: "La mesa no tiene una reserva asociada.",
  anfPresentes: "El beneficio del anfitrión necesita 5 o más presentes.",
  anfYa: "El beneficio del anfitrión ya se aplicó en esta mesa.",
  anfSinItems: "Marcá al menos un ítem del anfitrión.",
  resYaAsociada: "Esa reserva ya está asociada a una mesa.",
  resOtroDia: "Esa reserva no es de hoy.",
  resMesaConReserva: "La mesa ya tiene una reserva asociada.",
  resQuitarAnfitrion: "No se puede quitar la reserva: ya se aplicó el beneficio del anfitrión.",
  bajarPartes: (n: number) => `La mesa ya está dividida en ${n} partes: no se puede bajar de ${n} comensales.`,
  bajarNombres: (n: number) => `La mesa tiene ${n === 1 ? "1 nombre cargado" : `${n} nombres cargados`}: no se puede bajar de ${n} comensales.`,
} as const;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
});
afterEach(() => vi.useRealTimers());

/* ----------------------------------------------------------------------------------------------- */
/* helpers                                                                                          */
/* ----------------------------------------------------------------------------------------------- */

/** Everything a waiter action can touch: to prove a rejection changed nothing. */
const todo = (f: Fixture) =>
  f.t.run(async (ctx) => ({
    snap: {
      tableSessions: await ctx.db.query("tableSessions").collect(),
      tableAccesses: await ctx.db.query("tableAccesses").collect(),
      orders: await ctx.db.query("orders").collect(),
      orderItems: await ctx.db.query("orderItems").collect(),
      payments: await ctx.db.query("payments").collect(),
      balanceHolds: await ctx.db.query("balanceHolds").collect(),
      itemCoverage: await ctx.db.query("itemCoverage").collect(),
      discounts: await ctx.db.query("discounts").collect(),
      waiterCalls: await ctx.db.query("waiterCalls").collect(),
      sessionPersons: await ctx.db.query("sessionPersons").collect(),
      reservations: await ctx.db.query("reservations").collect(),
      auditLog: await ctx.db.query("auditLog").collect(),
      notificationDeliveries: await ctx.db.query("notificationDeliveries").collect(),
      tables: await ctx.db.query("tables").collect(),
    },
  }));

/** The rejection is a ConvexError with `code` (and `message` when given) and nothing was written. */
async function rechazado(f: Fixture, call: () => Promise<unknown>, code: string, message?: string) {
  const antes = await todo(f);
  await expectError(call(), code, message);
  expect(await todo(f)).toEqual(antes);
}

/** The payload of a ConvexError, or fails the test when the call did not reject with one. */
async function datosDeError(call: () => Promise<unknown>): Promise<Record<string, unknown>> {
  const e = (await call().then(
    () => undefined,
    (x: unknown) => x,
  )) as { data?: unknown } | undefined;
  expect(e, "expected the call to be rejected").toBeDefined();
  return (e?.data ?? {}) as Record<string, unknown>;
}

/** The call is rejected (any error: arg validation of Convex included) and nothing was written. */
async function rechazadoSiempre(f: Fixture, call: () => Promise<unknown>) {
  const antes = await todo(f);
  await expect(call()).rejects.toBeDefined();
  expect(await todo(f)).toEqual(antes);
}

async function escena() {
  const s = await salon();
  const qr = await s.f.t.run(async (ctx) => (await ctx.db.get(s.mesa3))!.qrId);
  const qr5 = await s.f.t.run(async (ctx) => (await ctx.db.get(s.mesa5))!.qrId);
  return { ...s, qr, qr5 };
}
type Escena = Awaited<ReturnType<typeof escena>>;

/** Table 3 with a 3-comensal session instead of 30, so names / parts limits are reachable. */
async function escenaChica() {
  const s = await escena();
  await s.f.as("mozo").mutation(api.cambiarComensales, { mesaId: s.mesa3, comensales: 3 });
  return s;
}

async function unirse(f: Fixture, qrId: string, sessionId: Id<"tableSessions">, dispositivo: string) {
  const { token } = await f.t.mutation(api.solicitar, { qrId, dispositivo });
  const acceso = await f.t.run(async (ctx) =>
    (await ctx.db.query("tableAccesses").collect()).find((a) => a.sessionId === sessionId && a.dispositivo === dispositivo),
  );
  await f.as("mozo").mutation(api.aceptar, { accesoId: acceso!._id });
  // `accesoId` is not enumerable: `{ ...diner }` is exactly the {qrId, token} the public functions take.
  return Object.defineProperty({ qrId, token }, "accesoId", { value: acceso!._id, enumerable: false }) as { qrId: string; token: string; accesoId: Id<"tableAccesses"> };
}

/** Milanesa jugosa 8.500 + Agua 1.500 = $ 10.000 (1.000.000 cents) on table 3. */
async function con10000(s: Escena) {
  const orden = await enviar(s.f, s.mesa3, [
    { productId: s.c.milanesa, opciones: [s.c.jugosa], cantidad: 1 },
    { productId: s.c.agua, opciones: [], cantidad: 1 },
  ]);
  return { orden, items: await itemsDe(s.f, orden) };
}

let nPago = 0;
const clavePago = () => `qa-mozo-pago-${String(++nPago).padStart(8, "0")}-abcdefgh`;
const cobrar = (s: Escena, a: Args = {}, quien: "mozo" | "encargado" = "mozo") =>
  s.f.as(quien).mutation(api.cobrarManual, { mesaId: s.mesa3, medio: "efectivo", clave: clavePago(), forma: "todo", ...a });
const estadoPago = async (s: Escena) => (await s.f.as("mozo").query(api.estadoDeMesa, { mesaId: s.mesa3 }))!;
const cerrarConMotivo = (s: Escena) => s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId, motivo: "Se fueron sin pagar" });
const sesionDe = (f: Fixture, id: Id<"tableSessions">) => f.t.run((ctx) => ctx.db.get(id));
const pagosDe = (f: Fixture) => f.t.run((ctx) => ctx.db.query("payments").collect());
const itemDoc = (f: Fixture, id: Id<"orderItems">) => f.t.run((ctx) => ctx.db.get(id));

/* ----------------------------------------------------------------------------------------------- */
/* 1. Access: who can use the waiter's screens                                                     */
/* ----------------------------------------------------------------------------------------------- */

describe("S1 S3 access: who can act as a waiter", () => {
  it("anonymous callers are UNAUTHENTICATED on every waiter function, and nothing is written", async () => {
    const { f, mesa3, sessionId } = await escena();
    const llamadas: [string, () => Promise<unknown>][] = [
      ["salon:mesas", () => f.t.query(api.salonMesas, {})],
      ["mesas:abrir", () => f.t.mutation(api.abrir, { mesaId: mesa3, comensales: 2 })],
      ["mesas:cerrar", () => f.t.mutation(api.cerrar, { sessionId })],
      ["comandas:enviar", () => f.t.mutation(api.enviar, { mesaId: mesa3, clave: clave(), items: [] })],
      ["comandas:mesa", () => f.t.query(api.mesaVista, { mesaId: mesa3 })],
      ["comandas:cuenta", () => f.t.query(api.cuentaMozo, { mesaId: mesa3 })],
      ["pagosMesa:cobrarManual", () => f.t.mutation(api.cobrarManual, { mesaId: mesa3, medio: "efectivo", clave: clavePago(), forma: "todo" })],
      ["descuentos:aplicar", () => f.t.mutation(api.aplicar, base(mesa3, f.users.dueno))],
      ["llamados:voyMesa", () => f.t.mutation(api.voyMesa, { sessionId })],
    ];
    for (const [nombre, llamar] of llamadas) {
      const antes = await todo(f);
      await expectError(llamar(), "UNAUTHENTICATED");
      expect(await todo(f), nombre).toEqual(antes);
    }
  });

  it("a deactivated waiter, a user without membership and an unknown identity are rejected (NOT_FOUND, no hint)", async () => {
    const { f, mesa3, sessionId } = await escena();
    for (const quien of ["desactivado", "sinMembresia", "ghost"] as const) {
      await rechazado(f, () => f.as(quien).query(api.salonMesas, {}), "NOT_FOUND");
      await rechazado(f, () => f.as(quien).mutation(api.abrir, { mesaId: mesa3, comensales: 2 }), "NOT_FOUND");
      await rechazado(f, () => f.as(quien).mutation(api.enviar, { mesaId: mesa3, clave: clave(), items: [] }), "NOT_FOUND");
      await rechazado(f, () => f.as(quien).mutation(api.voyMesa, { sessionId }), "NOT_FOUND");
      await rechazado(f, () => f.as(quien).mutation(api.cobrarManual, { mesaId: mesa3, medio: "efectivo", clave: clavePago(), forma: "todo" }), "NOT_FOUND");
    }
  });

  it("a waiter deactivated while holding the screen open is cut off on the next call", async () => {
    const { f, mesa3 } = await escena();
    await f.as("mozo").query(api.salonMesas, {});
    await f.t.run(async (ctx) => ctx.db.patch(f.memberships.mozo, { estado: "desactivada" }));
    await rechazado(f, () => f.as("mozo").mutation(api.cambiarComensales, { mesaId: mesa3, comensales: 4 }), "NOT_FOUND");
  });

  it("the kitchen role (no table / order / payment permissions) is FORBIDDEN on the waiter's screens", async () => {
    const { f, c, mesa3, sessionId } = await escena();
    const o = await enviar(f, mesa3, [flan(c)]);
    const [item] = await itemsDe(f, o);
    const dueno = f.users.dueno;
    const llamadas: [string, () => Promise<unknown>][] = [
      ["salon:mesas", () => f.as("cocina").query(api.salonMesas, {})],
      ["mesas:abrir", () => f.as("cocina").mutation(api.abrir, { mesaId: mesa3, comensales: 2 })],
      ["mesas:cerrar", () => f.as("cocina").mutation(api.cerrar, { sessionId, motivo: "x" })],
      ["mesas:cambiarComensales", () => f.as("cocina").mutation(api.cambiarComensales, { mesaId: mesa3, comensales: 4 })],
      ["comandas:enviar", () => f.as("cocina").mutation(api.enviar, { mesaId: mesa3, clave: clave(), items: [flan(c)] })],
      ["orders:entregarItem", () => f.as("cocina").mutation(api.entregarItem, { itemId: item._id })],
      ["pagosMesa:cobrarManual", () => f.as("cocina").mutation(api.cobrarManual, { mesaId: mesa3, medio: "efectivo", clave: clavePago(), forma: "todo" })],
      ["pagosMesa:estadoDeMesa", () => f.as("cocina").query(api.estadoDeMesa, { mesaId: mesa3 })],
      ["descuentos:aplicar", () => f.as("cocina").mutation(api.aplicar, base(mesa3, dueno))],
      ["llamados:voyMesa", () => f.as("cocina").mutation(api.voyMesa, { sessionId })],
      ["personas:crear", () => f.as("cocina").mutation(api.personaCrear, { mesaId: mesa3, nombre: "Ana" })],
      ["reservasMesa:delDia", () => f.as("cocina").query(api.delDia, {})],
    ];
    for (const [nombre, llamar] of llamadas) {
      const antes = await todo(f);
      await expectError(llamar(), "FORBIDDEN", MSG.noPermission);
      expect(await todo(f), nombre).toEqual(antes);
    }
  });

  it("the kitchen role cannot read the table's bill with prices and totals (S8)", async () => {
    const { f, c, mesa3 } = await escena();
    await enviar(f, mesa3, [flan(c), agua(c)]);
    await rechazado(f, () => f.as("cocina").query(api.cuentaMozo, { mesaId: mesa3 }), "FORBIDDEN", MSG.noPermission);
  });

  it("the bill with amounts is readable by mozo, encargado and dueño (S8)", async () => {
    const { f, c, mesa3 } = await escena();
    await enviar(f, mesa3, [flan(c), agua(c)]);
    for (const rol of ["mozo", "encargado", "dueno"] as const) {
      expect(await f.as(rol).query(api.cuentaMozo, { mesaId: mesa3 }), rol).toMatchObject({ consumo: expect.any(Number), saldo: expect.any(Number) });
    }
  });

  it("the waiter cannot do what is for encargado / dueño: void items, void payments, approve discounts, configure the salon, refund", async () => {
    const { f, c, mesa3 } = await escena();
    const o = await enviar(f, mesa3, [flan(c), agua(c)]);
    const [item] = await itemsDe(f, o);
    await cobrar({ f, mesa3 } as Escena, { forma: "monto", monto: 100000 });
    const [pago] = await pagosDe(f);
    const llamadas: [string, () => Promise<unknown>][] = [
      ["orders:anularItem", () => f.as("mozo").mutation(api.anularItem, { itemId: item._id, motivo: "se equivocó" })],
      ["orders:cancelar", () => f.as("mozo").mutation(api.cancelarPedidoOrden, { orderId: o, motivo: "se equivocó" })],
      ["pagosMesa:anular", () => f.as("mozo").mutation(api.anularCobro, { pagoId: pago._id, motivo: "error" })],
      ["descuentos:pendientes", () => f.as("mozo").query(api.pendientes, {})],
      ["salon:crearMesas", () => f.as("mozo").mutation(api.crearMesasDueno, { numeros: [90] })],
      ["salon:crearSector", () => f.as("mozo").mutation(api.crearSector, { nombre: "Patio" })],
      ["salon:setMesaActiva", () => f.as("mozo").mutation(api.setMesaActiva, { mesaId: mesa3, activa: false })],
      ["devoluciones:devolver", () => f.as("mozo").mutation(api.devolver, { paymentId: pago._id, monto: 100, motivo: "x" })],
      ["configuracion:guardarLimitesDescuento", () => f.as("mozo").mutation(api.guardarLimites, { activo: true, roles: [] })],
    ];
    for (const [nombre, llamar] of llamadas) {
      const antes = await todo(f);
      await expect(llamar(), nombre).rejects.toBeDefined();
      expect(await todo(f), nombre).toEqual(antes);
    }
    // The permission ones carry the exact ADR-007 message.
    await expectError(f.as("mozo").mutation(api.anularItem, { itemId: item._id, motivo: "x" }), "FORBIDDEN", MSG.noPermission);
    await expectError(f.as("mozo").mutation(api.anularCobro, { pagoId: pago._id, motivo: "x" }), "FORBIDDEN", MSG.noPermission);
    await expectError(f.as("mozo").query(api.pendientes, {}), "FORBIDDEN", MSG.noPermission);
  });
});

/* ----------------------------------------------------------------------------------------------- */
/* 2. Mis mesas / abrir / cerrar                                                                   */
/* ----------------------------------------------------------------------------------------------- */

describe("S1 S2 Mis mesas: listing, opening and closing", () => {
  it("lists every table with libre / ocupada and the open session's numbers", async () => {
    const { f, mesa3, mesa5 } = await escena();
    const mesas = await f.as("mozo").query(api.salonMesas, {});
    const m3 = mesas.find((m) => m._id === mesa3)!;
    const m5 = mesas.find((m) => m._id === mesa5)!;
    expect(m3).toMatchObject({ numero: 3, activa: true, estado: "ocupada", sesion: { comensales: 30, dispositivos: 0, pendientes: 0, listos: 0, llamados: 0 } });
    expect(m5).toMatchObject({ numero: 5, activa: true, estado: "libre", sesion: null });
    expect(await f.as("mozo").query(api.salonSectores, {})).toEqual([]);
  });

  it("opens a free table: one open session with the opener and a count, audited", async () => {
    const { f, mesa5 } = await escena();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 4 });
    expect(await sesionDe(f, sessionId)).toMatchObject({ estado: "abierta", comensales: 4, tableId: mesa5, abiertaPor: f.users.mozo });
    const filas = await f.t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).filter((r) => r.accion === "tables.open"));
    expect(filas.length).toBeGreaterThanOrEqual(1);
  });

  it("opening an already open table is a CONFLICT and keeps the original session", async () => {
    const { f, mesa3, sessionId } = await escena();
    await rechazado(f, () => f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 }), "CONFLICT", MSG.yaAbierta);
    expect((await sesionDe(f, sessionId))!.comensales).toBe(30);
  });

  it("two waiters opening the same table at once: exactly one session is created", async () => {
    const { f, mesa5 } = await escena();
    const r = await Promise.allSettled([
      f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 2 }),
      f.as("encargado").mutation(api.abrir, { mesaId: mesa5, comensales: 5 }),
    ]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const abiertas = await f.t.run(async (ctx) => (await ctx.db.query("tableSessions").collect()).filter((s) => s.tableId === mesa5 && s.estado === "abierta"));
    expect(abiertas).toHaveLength(1);
  });

  it("anti-tontos: comensales 0, negative, decimal, 51, NaN or Infinity are rejected and no session is created", async () => {
    const { f, mesa5 } = await escena();
    for (const comensales of [0, -1, 1.5, 51, 1000000, Number.NaN, Number.POSITIVE_INFINITY]) {
      await rechazado(f, () => f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales }), "INVALID_INPUT", MSG.comensales);
    }
  });

  it("an inactive table cannot be opened", async () => {
    const { f, mesa5 } = await escena();
    await f.as("dueno").mutation(api.setMesaActiva, { mesaId: mesa5, activa: false });
    await rechazado(f, () => f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 2 }), "INVALID_INPUT", MSG.inactiva);
  });

  it("closing a table with balance needs a motivo; with it, the table closes and the diner access dies", async () => {
    const s = await escena();
    const { f, mesa3, sessionId, qr } = s;
    const { items } = await con10000(s);
    // Consumed (listo) items are real balance; unprepared ones are voided on close (S7).
    for (const it of items) await f.as("cocina").mutation(api.prepararItem, { itemId: it._id, estado: "listo" });
    const diner = await unirse(f, qr, sessionId, "dispositivo-a-0001");
    expect(await f.t.query(api.estadoAcceso, diner)).toEqual({ estado: "activo" });
    await rechazado(f, () => f.as("mozo").mutation(api.cerrar, { sessionId }), "INVALID_INPUT", MSG.saldo);
    await rechazado(f, () => f.as("mozo").mutation(api.cerrar, { sessionId, motivo: "   " }), "INVALID_INPUT", MSG.saldo);
    await cerrarConMotivo(s);
    expect(await sesionDe(f, sessionId)).toMatchObject({ estado: "cerrada", cerradaPor: f.users.mozo, motivoCierre: "Se fueron sin pagar" });
    expect(await f.t.query(api.cuentaMesas, diner)).toBeNull();
    expect((await f.as("mozo").query(api.salonMesas, {})).find((m) => m._id === mesa3)!.estado).toBe("libre");
  });

  it("closing a fully paid table or one with no consumption needs no motivo", async () => {
    const s = await escena();
    await con10000(s);
    await cobrar(s);
    await s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId });
    const { sessionId: vacia } = await s.f.as("mozo").mutation(api.abrir, { mesaId: s.mesa5, comensales: 2 });
    await s.f.as("mozo").mutation(api.cerrar, { sessionId: vacia });
    expect((await sesionDe(s.f, vacia))!.estado).toBe("cerrada");
  });

  it("closing twice is INVALID_TRANSITION and the second tap changes nothing", async () => {
    const s = await escena();
    await cerrarConMotivo(s);
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId, motivo: "otra vez" }), "INVALID_TRANSITION", MSG.cerrada);
  });

  it("two waiters closing at once: one wins, the other gets the 'ya está cerrada' error", async () => {
    const s = await escena();
    const r = await Promise.allSettled([
      s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId, motivo: "uno" }),
      s.f.as("encargado").mutation(api.cerrar, { sessionId: s.sessionId, motivo: "dos" }),
    ]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect((await sesionDe(s.f, s.sessionId))!.estado).toBe("cerrada");
  });

  it("a table with a diner payment request in progress cannot be closed", async () => {
    const s = await escena();
    await con10000(s);
    const diner = await unirse(s.f, s.qr, s.sessionId, "dispositivo-a-0001");
    await s.f.t.mutation(api.pedirPago, { ...diner, medio: "efectivo", forma: "todo", clave: clavePago() });
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId, motivo: "me voy" }), "CONFLICT", MSG.cierreEnCurso);
  });

  it("closing a table cancels its active waiter calls and re-opening starts from a clean session", async () => {
    const s = await escena();
    await con10000(s);
    const diner = await unirse(s.f, s.qr, s.sessionId, "dispositivo-a-0001");
    await s.f.t.mutation(api.llamar, { ...diner, motivo: "pedir_cuenta" });
    await cerrarConMotivo(s);
    const llamados = await s.f.t.run((ctx) => ctx.db.query("waiterCalls").collect());
    expect(llamados.map((l) => l.estado)).toEqual(["cancelado"]);
    const { sessionId: nueva } = await s.f.as("mozo").mutation(api.abrir, { mesaId: s.mesa3, comensales: 2 });
    expect(nueva).not.toBe(s.sessionId);
    const v = await s.f.as("mozo").query(api.mesaVista, { mesaId: s.mesa3 });
    expect(v!.items).toEqual([]);
    expect(await cuenta(s.f, s.mesa3)).toMatchObject({ consumo: 0, descuentos: 0, pagado: 0, saldo: 0 });
  });

  it("closing a table takes its unprepared orders out of the kitchen queue (S7)", async () => {
    const s = await escena();
    const o = await enviar(s.f, s.mesa3, [{ productId: s.c.milanesa, opciones: [s.c.jugosa], cantidad: 1 }]);
    expect((await s.f.as("cocina").query(api.cola, {})).pedidos.map((p) => p._id)).toContain(o);
    await cerrarConMotivo(s);
    expect((await s.f.as("cocina").query(api.cola, {})).pedidos.map((p) => p._id)).not.toContain(o);
  });

  it("a table whose only balance is unprepared items closes without motivo: they are voided first (S7)", async () => {
    const s = await escena();
    const { orden } = await con10000(s);
    await s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId });
    expect((await sesionDe(s.f, s.sessionId))!.estado).toBe("cerrada");
    expect((await itemsDe(s.f, orden)).map((i) => i.anulado)).toEqual([true, true]);
  });

  it("real consumed balance still needs a motivo even when other items would be voided", async () => {
    const s = await escena();
    const { orden, items } = await con10000(s);
    await s.f.as("cocina").mutation(api.prepararItem, { itemId: items[1]._id, estado: "listo" });
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId }), "INVALID_INPUT", MSG.saldo);
    expect((await sesionDe(s.f, s.sessionId))!.estado).toBe("abierta");
    expect((await itemsDe(s.f, orden)).map((i) => i.anulado)).toEqual([false, false]);
  });

  it("closing a table voids its unprepared items with motivo 'mesa cerrada' and an audit row; prepared ones stay and the total follows (S7)", async () => {
    const s = await escena();
    const { orden, items } = await con10000(s);
    await s.f.as("cocina").mutation(api.prepararItem, { itemId: items[1]._id, estado: "listo" });
    await cerrarConMotivo(s);
    const [milanesa, agua] = await itemsDe(s.f, orden);
    expect(milanesa).toMatchObject({ anulado: true, motivoAnulacion: "mesa cerrada" });
    expect(agua).toMatchObject({ anulado: false, estadoPreparacion: "listo" });
    const auditoria = await s.f.t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).filter((r) => r.accion === "orderItems.void"));
    expect(auditoria.map((r) => [r.entidadId, r.motivo])).toEqual([[milanesa._id, "mesa cerrada"]]);
    // the closed session keeps a bill that no longer charges the voided item (money invariant)
    const consumo = await s.f.t.run(async (ctx) => {
      const filas = await ctx.db.query("orderItems").collect();
      return filas.filter((i) => !i.anulado).reduce((a, i) => a + i.precioUnitario * i.cantidad, 0);
    });
    expect(consumo).toBe(150000);
  });

  it("the kitchen cannot prepare the items of a closed table (K1)", async () => {
    const s = await escena();
    const { orden } = await con10000(s);
    const [, agua] = await itemsDe(s.f, orden);
    await s.f.as("cocina").mutation(api.prepararItem, { itemId: agua._id, estado: "en_preparacion" });
    await cerrarConMotivo(s);
    await rechazado(s.f, () => s.f.as("cocina").mutation(api.prepararItem, { itemId: agua._id, estado: "listo" }), "CONFLICT", MSG.sinSesion);
  });

  it("closing a table with a motivo over 500 characters is rejected with a clear message", async () => {
    const s = await escena();
    await con10000(s);
    const largo = "x".repeat(501);
    const antes = await todo(s.f);
    const e = await datosDeError(() => s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId, motivo: largo }));
    expect(e.code).toBe("INVALID_INPUT");
    expect(e.message).toBe("El motivo no puede superar los 500 caracteres.");
    expect(await todo(s.f)).toEqual(antes);
  });

  it("changing comensales: up and down within limits; below the loaded names / fixed parts / 1..50 range is rejected", async () => {
    const s = await escenaChica();
    const { f, mesa3 } = s;
    expect(await f.as("mozo").mutation(api.cambiarComensales, { mesaId: mesa3, comensales: 5 })).toEqual({ comensales: 5 });
    await f.as("mozo").mutation(api.personaCrear, { mesaId: mesa3, nombre: "Ana" });
    await f.as("mozo").mutation(api.personaCrear, { mesaId: mesa3, nombre: "Beto" });
    await f.as("mozo").mutation(api.dividirMesa, { mesaId: mesa3, partes: 4 });
    await rechazado(f, () => f.as("mozo").mutation(api.cambiarComensales, { mesaId: mesa3, comensales: 3 }), "CONFLICT", MSG.bajarPartes(4));
    for (const comensales of [0, -2, 2.5, 51, Number.NaN]) {
      await rechazado(f, () => f.as("mozo").mutation(api.cambiarComensales, { mesaId: mesa3, comensales }), "INVALID_INPUT", MSG.comensales);
    }
    // A table without a division but with names.
    await f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId });
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 3 });
    await f.as("mozo").mutation(api.personaCrear, { mesaId: mesa3, nombre: "Ana" });
    await f.as("mozo").mutation(api.personaCrear, { mesaId: mesa3, nombre: "Beto" });
    await rechazado(f, () => f.as("mozo").mutation(api.cambiarComensales, { mesaId: mesa3, comensales: 1 }), "CONFLICT", MSG.bajarNombres(2));
    expect((await sesionDe(f, sessionId))!.comensales).toBe(3);
  });

  it("changing comensales of a closed / free table is CONFLICT 'La mesa no está abierta.'", async () => {
    const { f, mesa5 } = await escena();
    await rechazado(f, () => f.as("mozo").mutation(api.cambiarComensales, { mesaId: mesa5, comensales: 3 }), "CONFLICT", MSG.sinSesion);
  });
});

/* ----------------------------------------------------------------------------------------------- */
/* 3. Pedidos de ingreso y dispositivos                                                            */
/* ----------------------------------------------------------------------------------------------- */

describe("S1 S2 entry requests and devices", () => {
  async function pedido(s: Escena, dispositivo = "dispositivo-a-0001") {
    const { token } = await s.f.t.mutation(api.solicitar, { qrId: s.qr, dispositivo });
    const [solicitud] = (await s.f.as("mozo").query(api.solicitudes, { sessionId: s.sessionId })).slice(-1);
    return { token, accesoId: solicitud._id };
  }

  it("accept turns the request into an active device; reject kills it; both are listed and audited", async () => {
    const s = await escena();
    const a = await pedido(s, "dispositivo-a-0001");
    const b = await pedido(s, "dispositivo-b-0002");
    expect((await s.f.as("mozo").query(api.salonMesas, {})).find((m) => m._id === s.mesa3)!.sesion!.pendientes).toBe(2);
    await s.f.as("mozo").mutation(api.aceptar, { accesoId: a.accesoId });
    await s.f.as("mozo").mutation(api.rechazarAcceso, { accesoId: b.accesoId });
    expect(await s.f.t.query(api.estadoAcceso, { qrId: s.qr, token: a.token })).toEqual({ estado: "activo" });
    expect(await s.f.t.query(api.estadoAcceso, { qrId: s.qr, token: b.token })).toEqual({ estado: "rechazado" });
    expect((await s.f.as("mozo").query(api.dispositivos, { sessionId: s.sessionId })).map((x) => x.estado).sort()).toEqual(["activo", "rechazado"]);
    const acciones = await s.f.t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).map((r) => r.accion));
    expect(acciones).toEqual(expect.arrayContaining(["tables.acceptAccess", "tables.rejectAccess"]));
  });

  it("accepting or rejecting the same request twice (double tap / two waiters) is INVALID_TRANSITION and changes nothing", async () => {
    const s = await escena();
    const a = await pedido(s);
    await s.f.as("mozo").mutation(api.aceptar, { accesoId: a.accesoId });
    await rechazado(s.f, () => s.f.as("encargado").mutation(api.aceptar, { accesoId: a.accesoId }), "INVALID_TRANSITION", MSG.noPendiente);
    await rechazado(s.f, () => s.f.as("encargado").mutation(api.rechazarAcceso, { accesoId: a.accesoId }), "INVALID_TRANSITION", MSG.noPendiente);
  });

  it("a request older than 10 minutes cannot be accepted any more", async () => {
    const s = await escena();
    const a = await pedido(s);
    vi.setSystemTime(AHORA + 10 * 60_000 + 1000);
    expect(await s.f.as("mozo").query(api.solicitudes, { sessionId: s.sessionId })).toEqual([]);
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.aceptar, { accesoId: a.accesoId }), "INVALID_TRANSITION", MSG.noPendiente);
  });

  it("revoking a device kills its access; revoking twice or a pending / rejected one is INVALID_TRANSITION", async () => {
    const s = await escena();
    const a = await unirse(s.f, s.qr, s.sessionId, "dispositivo-a-0001");
    const p = await pedido(s, "dispositivo-b-0002");
    await s.f.as("mozo").mutation(api.revocar, { accesoId: a.accesoId });
    expect(await s.f.t.query(api.estadoAcceso, a)).toEqual({ estado: "revocado" });
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.revocar, { accesoId: a.accesoId }), "INVALID_TRANSITION", MSG.accesoInactivo);
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.revocar, { accesoId: p.accesoId }), "INVALID_TRANSITION", MSG.accesoInactivo);
  });

  it("stale requests of a closed session cannot be accepted (the close expires them)", async () => {
    const s = await escena();
    const a = await pedido(s);
    await cerrarConMotivo(s);
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.aceptar, { accesoId: a.accesoId }), "INVALID_TRANSITION", MSG.noPendiente);
  });
});

/* ----------------------------------------------------------------------------------------------- */
/* 4. Comandas                                                                                     */
/* ----------------------------------------------------------------------------------------------- */

describe("S1 S2 comandas: sending items to the kitchen", () => {
  it("sends several items together: one order, items pendiente, visible in Mesa without any amount", async () => {
    const { f, c, mesa3 } = await escena();
    const id = await enviar(f, mesa3, [flan(c, 2), agua(c), { productId: c.milanesa, opciones: [c.cocida, c.queso, c.huevo], cantidad: 1, notas: "  sin sal  " }]);
    const v = (await f.as("mozo").query(api.mesaVista, { mesaId: mesa3 }))!;
    expect(v.mesa.numero).toBe(3);
    expect(v.items).toHaveLength(3);
    expect(v.items.map((i) => i.estado)).toEqual(["pendiente", "pendiente", "pendiente"]);
    expect(v.items[2]).toMatchObject({ nombre: "Milanesa", variantes: ["Cocida", "Queso", "Huevo"], notas: "sin sal", anulado: false, pagado: false });
    for (const i of v.items) for (const k of Object.keys(i)) expect(["precioUnitario", "subtotal", "precio", "monto", "total"]).not.toContain(k);
    expect((await itemsDe(f, id)).map((i) => i.cantidad)).toEqual([2, 1, 1]);
  });

  it("double tap on Enviar (same clave): one order only; the retry returns the same id", async () => {
    const { f, c, mesa3 } = await escena();
    const k = clave();
    const a = await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: k, items: [flan(c)] });
    const b = await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: k, items: [flan(c)] });
    expect(b.id).toBe(a.id);
    expect(await itemsDe(f, a.id)).toHaveLength(1);
    expect((await f.t.run((ctx) => ctx.db.query("orders").collect())).length).toBe(1);
  });

  it("two simultaneous sends with the same clave create one order", async () => {
    const { f, c, mesa3 } = await escena();
    const k = clave();
    const r = await Promise.allSettled([
      f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: k, items: [flan(c)] }),
      f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: k, items: [flan(c)] }),
    ]);
    expect(r.every((x) => x.status === "fulfilled")).toBe(true);
    expect((await f.t.run((ctx) => ctx.db.query("orders").collect())).length).toBe(1);
  });

  it("a clave reused on another table is CONFLICT and does not leak the other table's order", async () => {
    const { f, c, mesa3, mesa5 } = await escena();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 2 });
    const k = clave();
    await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: k, items: [flan(c)] });
    await rechazado(f, () => f.as("mozo").mutation(api.enviar, { mesaId: mesa5, clave: k, items: [flan(c)] }), "CONFLICT", MSG.claveUsada);
  });

  it("malformed claves (empty, short, spaces, 65 chars) are INVALID_INPUT", async () => {
    const { f, c, mesa3 } = await escena();
    for (const k of ["", "corta", "con espacios en la clave 1234", "x".repeat(65), "ñandú-ñandú-ñandú-ñandú"]) {
      await rechazado(f, () => f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: k, items: [flan(c)] }), "INVALID_INPUT", MSG.clave);
    }
  });

  it("an empty comanda is rejected", async () => {
    const { f, mesa3 } = await escena();
    await rechazado(f, () => f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: clave(), items: [] }), "INVALID_INPUT", MSG.sinItems);
  });

  it("anti-tontos: quantity 0, negative, decimal, 100, NaN or Infinity are rejected and nothing is stored", async () => {
    const { f, c, mesa3 } = await escena();
    for (const cantidad of [0, -1, 1.5, 0.1, 100, 1e9, Number.NaN, Number.POSITIVE_INFINITY]) {
      await rechazado(f, () => f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: clave(), items: [{ productId: c.flan, opciones: [], cantidad }] }), "INVALID_INPUT", MSG.cantidad);
    }
    expect(await f.t.run((ctx) => ctx.db.query("orderItems").collect())).toEqual([]);
  });

  it("quantity 99 (the limit) is accepted", async () => {
    const { f, c, mesa3 } = await escena();
    const id = await enviar(f, mesa3, [flan(c, 99)]);
    expect((await itemsDe(f, id))[0].cantidad).toBe(99);
    const b = await cuenta(f, mesa3);
    expect(b.consumo).toBe(99 * 300000);
    identidad(b);
  });

  it("anti-tontos: notes of 141 characters are rejected; 140, blank, emoji and markup are kept as plain text", async () => {
    const { f, c, mesa3 } = await escena();
    await rechazado(f, () => f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: clave(), items: [{ ...flan(c), notas: "a".repeat(141) }] }), "INVALID_INPUT", MSG.notas);
    const id = await enviar(f, mesa3, [
      { ...flan(c), notas: "b".repeat(140) },
      { ...flan(c), notas: "   " },
      { ...flan(c), notas: "<script>alert(1)</script> 🍰" },
    ]);
    const items = await itemsDe(f, id);
    expect(items.map((i) => i.notas)).toEqual(["b".repeat(140), undefined, "<script>alert(1)</script> 🍰"]);
  });

  it("a sold-out or inactive product is rejected naming it, and one bad item rejects the whole comanda", async () => {
    const { f, c, mesa3 } = await escena();
    await f.as("dueno").mutation(makeFunctionReference<"mutation">("disponibilidad:marcarAgotado"), { productId: c.flan, hastaNuevoAviso: true });
    await rechazado(f, () => f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: clave(), items: [agua(c), flan(c)] }), "CONFLICT", MSG.agotado("Flan"));
    await f.as("dueno").mutation(makeFunctionReference<"mutation">("products:setActivo"), { productId: c.agua, activo: false });
    await rechazado(f, () => f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: clave(), items: [agua(c)] }), "CONFLICT", '"Agua" no está disponible.');
  });

  it("variants: missing required, duplicated option, option of another product and over the group maximum are rejected", async () => {
    const { f, c, mesa3 } = await escena();
    const enviarItem = (item: Args) => () => f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: clave(), items: [item] });
    await rechazado(f, enviarItem({ productId: c.milanesa, opciones: [], cantidad: 1 }), "INVALID_INPUT", MSG.incompleto("Milanesa"));
    await rechazado(f, enviarItem({ productId: c.milanesa, opciones: [c.jugosa, c.queso, c.queso], cantidad: 1 }), "INVALID_INPUT");
    await rechazado(f, enviarItem({ productId: c.milanesa, opciones: [c.jugosa, c.cocida], cantidad: 1 }), "INVALID_INPUT");
    await rechazado(f, enviarItem({ productId: c.flan, opciones: [c.queso], cantidad: 1 }), "INVALID_INPUT");
    await rechazado(f, enviarItem({ productId: c.milanesa, opciones: [c.jugosa, c.queso, c.huevo, c.queso], cantidad: 1 }), "INVALID_INPUT");
  });

  it("price manipulation: a price or total in the payload is rejected before anything is written", async () => {
    const { f, c, mesa3 } = await escena();
    await rechazadoSiempre(f, () => f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: clave(), items: [{ ...flan(c), precioUnitario: 1 }] }));
    await rechazadoSiempre(f, () => f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: clave(), items: [flan(c)], total: 1 }));
  });

  it("sending to a free table or to a table whose session just closed is CONFLICT 'La mesa no está abierta.'", async () => {
    const s = await escena();
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.enviar, { mesaId: s.mesa5, clave: clave(), items: [flan(s.c)] }), "CONFLICT", MSG.sinSesion);
    await cerrarConMotivo(s);
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.enviar, { mesaId: s.mesa3, clave: clave(), items: [flan(s.c)] }), "CONFLICT", MSG.sinSesion);
  });

  it("a retry of a send that was stored (lost response) still returns the order even if the table closed meanwhile", async () => {
    const s = await escena();
    const k = clave();
    const a = await s.f.as("mozo").mutation(api.enviar, { mesaId: s.mesa3, clave: k, items: [flan(s.c)] });
    await cerrarConMotivo(s);
    const b = await s.f.as("mozo").mutation(api.enviar, { mesaId: s.mesa3, clave: k, items: [flan(s.c)] });
    expect(b.id).toBe(a.id);
  });

  it("the Mesa and cuenta queries read a malformed / foreign / free-table id as null, never an error", async () => {
    const { f, c, mesa5, sessionId } = await escena();
    for (const mesaId of ["", "no-es-un-id", "x".repeat(40), sessionId as string, f.users.mozo as string]) {
      expect(await f.as("mozo").query(api.mesaVista, { mesaId })).toBeNull();
      expect(await f.as("mozo").query(api.cuentaMozo, { mesaId })).toBeNull();
      expect(await f.as("mozo").query(api.estadoDeMesa, { mesaId })).toBeNull();
      expect(await f.as("mozo").query(api.cobrosDeMesa, { mesaId })).toBeNull();
      expect(await f.as("mozo").query(api.deSesion, { mesaId })).toEqual([]);
    }
    expect(await f.as("mozo").query(api.cuentaMozo, { mesaId: mesa5 })).toBeNull();
    expect((await f.as("mozo").query(api.mesaVista, { mesaId: mesa5 }))!.sesion).toBeNull();
    void c;
  });
});

/* ----------------------------------------------------------------------------------------------- */
/* 5. Items: entregar y anular                                                                     */
/* ----------------------------------------------------------------------------------------------- */

describe("S1 S2 items: deliver and void", () => {
  it("delivering follows the kitchen: pendiente / en preparación items cannot be delivered; listo can, once", async () => {
    const { f, c, mesa3 } = await escena();
    const o = await enviar(f, mesa3, [flan(c), agua(c)]);
    const [item] = await itemsDe(f, o);
    await rechazado(f, () => f.as("mozo").mutation(api.entregarItem, { itemId: item._id }), "INVALID_TRANSITION");
    await f.as("cocina").mutation(api.prepararItem, { itemId: item._id, estado: "en_preparacion" });
    await rechazado(f, () => f.as("mozo").mutation(api.entregarItem, { itemId: item._id }), "INVALID_TRANSITION");
    await f.as("cocina").mutation(api.prepararItem, { itemId: item._id, estado: "listo" });
    expect((await f.as("mozo").query(api.salonMesas, {})).find((m) => m._id === mesa3)!.sesion!.listos).toBe(1);
    await f.as("mozo").mutation(api.entregarItem, { itemId: item._id });
    expect((await itemDoc(f, item._id))!.estadoPreparacion).toBe("entregado");
    await rechazado(f, () => f.as("mozo").mutation(api.entregarItem, { itemId: item._id }), "INVALID_TRANSITION");
  });

  it("delivering every live item makes the order entregado; a voided item does not hold it back", async () => {
    const { f, c, mesa3 } = await escena();
    const o = await enviar(f, mesa3, [flan(c), agua(c)]);
    const [a, b] = await itemsDe(f, o);
    await f.as("encargado").mutation(api.anularItem, { itemId: b._id, motivo: "ya no quiere" });
    await f.as("cocina").mutation(api.prepararItem, { itemId: a._id, estado: "listo" });
    await f.as("mozo").mutation(api.entregarItem, { itemId: a._id });
    expect((await f.t.run((ctx) => ctx.db.get(o)))!.estado).toBe("entregado");
  });

  it("a voided item cannot be delivered", async () => {
    const { f, c, mesa3 } = await escena();
    const o = await enviar(f, mesa3, [flan(c), agua(c)]);
    const [a] = await itemsDe(f, o);
    await f.as("cocina").mutation(api.prepararItem, { itemId: a._id, estado: "listo" });
    await f.as("encargado").mutation(api.anularItem, { itemId: a._id, motivo: "se cayó" });
    await rechazado(f, () => f.as("mozo").mutation(api.entregarItem, { itemId: a._id }), "INVALID_TRANSITION");
  });

  it("voiding (encargado) needs a motivo, keeps the row, lowers the bill, notifies, is audited; the identity holds", async () => {
    const { f, c, mesa3 } = await escena();
    const o = await enviar(f, mesa3, [flan(c), agua(c)]);
    const [a] = await itemsDe(f, o);
    await rechazado(f, () => f.as("encargado").mutation(api.anularItem, { itemId: a._id, motivo: "" }), "INVALID_INPUT", MSG.motivoAnular);
    await rechazado(f, () => f.as("encargado").mutation(api.anularItem, { itemId: a._id, motivo: "   " }), "INVALID_INPUT", MSG.motivoAnular);
    await f.as("encargado").mutation(api.anularItem, { itemId: a._id, motivo: "  pidió otra cosa  " });
    expect(await itemDoc(f, a._id)).toMatchObject({ anulado: true, motivoAnulacion: "pidió otra cosa" });
    const b = await cuenta(f, mesa3);
    expect(b).toMatchObject({ consumo: 150000, saldo: 150000 });
    identidad(b);
    const v = (await f.as("mozo").query(api.mesaVista, { mesaId: mesa3 }))!;
    expect(v.items.find((i) => i._id === a._id)).toMatchObject({ anulado: true, motivoAnulacion: "pidió otra cosa" });
    const auditoria = await f.t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).filter((r) => r.accion === "orderItems.void"));
    expect(auditoria).toHaveLength(1);
  });

  it("voiding the same item twice (double tap / two waiters) is INVALID_TRANSITION and changes nothing", async () => {
    const { f, c, mesa3 } = await escena();
    const o = await enviar(f, mesa3, [flan(c)]);
    const [a] = await itemsDe(f, o);
    await f.as("encargado").mutation(api.anularItem, { itemId: a._id, motivo: "uno" });
    await rechazado(f, () => f.as("dueno").mutation(api.anularItem, { itemId: a._id, motivo: "dos" }), "INVALID_TRANSITION");
    expect((await itemDoc(f, a._id))!.motivoAnulacion).toBe("uno");
  });

  it("voiding a delivered item is allowed while nothing is paid", async () => {
    const { f, c, mesa3 } = await escena();
    const o = await enviar(f, mesa3, [flan(c)]);
    const [a] = await itemsDe(f, o);
    await f.as("cocina").mutation(api.prepararItem, { itemId: a._id, estado: "listo" });
    await f.as("mozo").mutation(api.entregarItem, { itemId: a._id });
    await f.as("encargado").mutation(api.anularItem, { itemId: a._id, motivo: "no le gustó" });
    expect((await itemDoc(f, a._id))!.anulado).toBe(true);
  });

  it("voiding an item after the table paid it is CONFLICT 'Registrá la devolución antes…' and the bill is untouched", async () => {
    const s = await escena();
    const { orden, items } = await con10000(s);
    await cobrar(s);
    await rechazado(s.f, () => s.f.as("encargado").mutation(api.anularItem, { itemId: items[0]._id, motivo: "tarde" }), "CONFLICT", MSG.cobradoAnular);
    await rechazado(s.f, () => s.f.as("encargado").mutation(api.cancelarPedidoOrden, { orderId: orden, motivo: "tarde" }), "CONFLICT", MSG.cobradoAnular);
    identidad(await cuenta(s.f, s.mesa3));
  });

  it("voiding the whole order (encargado) voids every live item with the same motivo and clears the saldo", async () => {
    const { f, c, mesa3 } = await escena();
    const o = await enviar(f, mesa3, [flan(c), agua(c)]);
    await f.as("encargado").mutation(api.cancelarPedidoOrden, { orderId: o, motivo: "mesa equivocada" });
    expect((await itemsDe(f, o)).every((i) => i.anulado && i.motivoAnulacion === "mesa equivocada")).toBe(true);
    expect(await cuenta(f, mesa3)).toMatchObject({ consumo: 0, saldo: 0 });
  });

  it("voiding with a motivo over 500 characters is rejected with a clear message", async () => {
    const { f, c, mesa3 } = await escena();
    const o = await enviar(f, mesa3, [flan(c)]);
    const [a] = await itemsDe(f, o);
    const antes = await todo(f);
    const e = await datosDeError(() => f.as("encargado").mutation(api.anularItem, { itemId: a._id, motivo: "x".repeat(501) }));
    expect(e.code).toBe("INVALID_INPUT");
    expect(e.message).toBe("El motivo no puede superar los 500 caracteres.");
    expect(await todo(f)).toEqual(antes);
  });

  it("items of a CLOSED table cannot be voided (the closed bill stays as it was)", async () => {
    const s = await escena();
    const { items } = await con10000(s);
    await cerrarConMotivo(s);
    await rechazado(s.f, () => s.f.as("encargado").mutation(api.anularItem, { itemId: items[0]._id, motivo: "tarde" }), "CONFLICT", MSG.sinSesion);
  });

  it("items of a CLOSED table cannot be marked as delivered by a stale screen", async () => {
    const s = await escena();
    const { items } = await con10000(s);
    await s.f.as("cocina").mutation(api.prepararItem, { itemId: items[1]._id, estado: "listo" });
    await cerrarConMotivo(s);
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.entregarItem, { itemId: items[1]._id }), "CONFLICT", MSG.sinSesion);
  });

  it("'Listos para entregar' strip: the waiter delivers a whole ready order once; a second tap is INVALID_TRANSITION", async () => {
    const { f, c, mesa3 } = await escena();
    const o = await enviar(f, mesa3, [flan(c), agua(c)]);
    for (const i of await itemsDe(f, o)) await f.as("cocina").mutation(api.prepararItem, { itemId: i._id, estado: "listo" });
    expect((await f.as("mozo").query(api.listos, {})).map((x) => x._id)).toEqual([o]);
    await f.as("mozo").mutation(api.atenderPedido, { orderId: o, estado: "entregado" });
    expect(await f.as("mozo").query(api.listos, {})).toEqual([]);
    await rechazado(f, () => f.as("mozo").mutation(api.atenderPedido, { orderId: o, estado: "entregado" }), "INVALID_TRANSITION");
  });

  it("delivering a whole order from the 'Listos' strip moves its ready items to 'entregado'", async () => {
    const { f, c, mesa3 } = await escena();
    const o = await enviar(f, mesa3, [flan(c), agua(c)]);
    for (const i of await itemsDe(f, o)) await f.as("cocina").mutation(api.prepararItem, { itemId: i._id, estado: "listo" });
    await f.as("mozo").mutation(api.atenderPedido, { orderId: o, estado: "entregado" });
    expect((await itemsDe(f, o)).map((i) => i.estadoPreparacion)).toEqual(["entregado", "entregado"]);
    expect((await f.as("mozo").query(api.salonMesas, {})).find((m) => m._id === mesa3)!.sesion!.listos).toBe(0);
  });

  it("'Listos para entregar' does not offer the ready orders of a table that already closed", async () => {
    const s = await escena();
    const o = await enviar(s.f, s.mesa3, [flan(s.c)]);
    for (const i of await itemsDe(s.f, o)) await s.f.as("cocina").mutation(api.prepararItem, { itemId: i._id, estado: "listo" });
    await cerrarConMotivo(s);
    expect((await s.f.as("mozo").query(api.listos, {})).map((x) => x._id)).not.toContain(o);
  });
});

/* ----------------------------------------------------------------------------------------------- */
/* 6. Descuentos                                                                                   */
/* ----------------------------------------------------------------------------------------------- */

describe("S1 S2 descuentos: applying, voiding, limits", () => {
  it("authorizers list: only active users with discounts.approve, id and name only", async () => {
    const { f } = await escena();
    const lista = await f.as("mozo").query(api.autorizadores, {});
    expect(lista.map((u) => u.nombre).sort()).toEqual(["dueno", "encargado", "gestor"]);
    for (const u of lista) expect(Object.keys(u).sort()).toEqual(["_id", "nombre"]);
  });

  it("a whole-bill percentage and an item amount both apply, show in the list and keep the identity", async () => {
    const { f, c, mesa3 } = await escena();
    const o = await enviar(f, mesa3, [flan(c), agua(c)]);
    const [flanItem] = await itemsDe(f, o);
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { valor: 10 }));
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.encargado, { alcance: "item", itemId: flanItem._id, tipo: "monto", valor: 10000, motivo: "Cortesía" }));
    const b = await cuenta(f, mesa3);
    expect(b.consumo).toBe(450000);
    expect(b.descuentos).toBeGreaterThan(0);
    identidad(b);
    const lista = await f.as("mozo").query(api.deSesion, { mesaId: mesa3 });
    expect(lista.map((x) => x.estado)).toEqual(["aplicado", "aplicado"]);
  });

  it("the same clave twice (double tap) creates one discount; on another table it is CONFLICT", async () => {
    const { f, c, mesa3, mesa5 } = await escena();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 2 });
    await enviar(f, mesa3, [flan(c)]);
    await enviar(f, mesa5, [flan(c)]);
    const args = base(mesa3, f.users.dueno);
    const a = await f.as("mozo").mutation(api.aplicar, args);
    const b = await f.as("mozo").mutation(api.aplicar, args);
    expect(b.id).toBe(a.id);
    expect(await f.t.run((ctx) => ctx.db.query("discounts").collect())).toHaveLength(1);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, { ...args, mesaId: mesa5 }), "CONFLICT", MSG.claveUsada);
  });

  it("anti-tontos: percentage 0, negative, over 100, NaN, Infinity are rejected", async () => {
    const { f, c, mesa3 } = await escena();
    await enviar(f, mesa3, [flan(c)]);
    for (const valor of [0, 0.5, -10, 100.01, 101, 1000, Number.NaN, Number.POSITIVE_INFINITY]) {
      await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { valor })), "INVALID_INPUT", MSG.porcentaje);
    }
  });

  it("anti-tontos: a monto of 0, negative, decimal, NaN, Infinity or beyond what the bill has is rejected", async () => {
    const { f, c, mesa3 } = await escena();
    await enviar(f, mesa3, [flan(c)]);
    for (const valor of [0, -1, 10.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { tipo: "monto", valor })), "INVALID_INPUT", MSG.monto);
    }
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { tipo: "monto", valor: 300001 })), "INVALID_INPUT", MSG.montoExcede);
    const ok = await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { tipo: "monto", valor: 300000 }));
    expect(ok.id).toBeDefined();
    expect(await cuenta(f, mesa3)).toMatchObject({ saldo: 0 });
  });

  it("anti-tontos: blank / huge motivo, a waiter as authorizer, a deactivated authorizer and a bad scope are rejected", async () => {
    const { f, c, mesa3 } = await escena();
    const o = await enviar(f, mesa3, [flan(c)]);
    const [item] = await itemsDe(f, o);
    for (const motivo of ["", "    ", "m".repeat(501)]) {
      await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { motivo })), "INVALID_INPUT", MSG.motivoDesc);
    }
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.mozo)), "INVALID_INPUT", MSG.autorizador);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.cocina)), "INVALID_INPUT", MSG.autorizador);
    await f.t.run((ctx) => ctx.db.patch(f.memberships.encargado, { estado: "desactivada" }));
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.encargado)), "INVALID_INPUT", MSG.autorizador);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { alcance: "item" })), "INVALID_INPUT", MSG.alcance);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { alcance: "sesion", itemId: item._id })), "INVALID_INPUT", MSG.alcance);
  });

  it("nothing to discount: an empty bill, a voided item, a paid item and an item of another table are rejected", async () => {
    const s = await escena();
    const { f, c, mesa3, mesa5 } = s;
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 2 });
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno)), "CONFLICT", MSG.nadaPendiente);
    const o5 = await enviar(f, mesa5, [flan(c)]);
    const [ajeno] = await itemsDe(f, o5);
    const o = await enviar(f, mesa3, [flan(c), agua(c)]);
    const [a, b] = await itemsDe(f, o);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { alcance: "item", itemId: ajeno._id })), "NOT_FOUND");
    await f.as("encargado").mutation(api.anularItem, { itemId: a._id, motivo: "x" });
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { alcance: "item", itemId: a._id })), "CONFLICT", MSG.itemAnulado);
    await pagarPedido(f, o, 150000);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { alcance: "item", itemId: b._id })), "CONFLICT", MSG.itemPagado);
  });

  it("stacking: 100 % on an item and then again, or 60 % + 60 %, never takes more than the item costs", async () => {
    const { f, c, mesa3 } = await escena();
    const o = await enviar(f, mesa3, [flan(c), agua(c)]);
    const [flanItem, aguaItem] = await itemsDe(f, o);
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { alcance: "item", itemId: flanItem._id, valor: 100 }));
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { alcance: "item", itemId: flanItem._id, valor: 10 })), "CONFLICT", MSG.nadaPendiente);
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { alcance: "item", itemId: aguaItem._id, valor: 60 }));
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { alcance: "item", itemId: aguaItem._id, valor: 60 }));
    const b = await cuenta(f, mesa3);
    expect(b.descuentos).toBeLessThanOrEqual(b.consumo);
    expect(b.saldo).toBeGreaterThanOrEqual(0);
    identidad(b);
  });

  it("the whole bill twice (10 % + 10 %) add up over the price (20 %), the identity holds and the saldo is never negative", async () => {
    const { f, c, mesa3 } = await escena();
    await enviar(f, mesa3, [flan(c), agua(c)]);
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { valor: 10 }));
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { valor: 10 }));
    const b = await cuenta(f, mesa3);
    expect(b.descuentos).toBe(90000); // percentages are over the price, not compounding: 10 % + 10 % = 20 %
    identidad(b);
  });

  it("a 100 % discount on the whole bill leaves nothing to collect: cobrar is 'sin saldo' and no payment is created", async () => {
    const s = await escena();
    await enviar(s.f, s.mesa3, [flan(s.c)]);
    await s.f.as("mozo").mutation(api.aplicar, base(s.mesa3, s.f.users.dueno, { valor: 100 }));
    expect(await cuenta(s.f, s.mesa3)).toMatchObject({ saldo: 0 });
    await rechazado(s.f, () => cobrar(s), "CONFLICT", MSG.sinSaldo);
  });

  it("changing the bill during a payment in progress is blocked: a discount cannot be loaded or voided under a hold", async () => {
    const s = await escena();
    await enviar(s.f, s.mesa3, [flan(s.c), agua(s.c)]);
    const { id } = await s.f.as("mozo").mutation(api.aplicar, base(s.mesa3, s.f.users.dueno, { valor: 10 }));
    const diner = await unirse(s.f, s.qr, s.sessionId, "dispositivo-a-0001");
    await s.f.t.mutation(api.pedirPago, { ...diner, medio: "efectivo", forma: "todo", clave: clavePago() });
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.aplicar, base(s.mesa3, s.f.users.dueno, { valor: 5 })), "CONFLICT", MSG.descEnCurso);
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.anular, { discountId: id }), "CONFLICT", MSG.descEnCurso);
  });

  it("voiding a discount restores the bill; voiding it twice is INVALID_TRANSITION; a motivo over 500 chars is rejected", async () => {
    const { f, c, mesa3 } = await escena();
    await enviar(f, mesa3, [flan(c)]);
    const { id } = await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { valor: 50 }));
    await rechazado(f, () => f.as("mozo").mutation(api.anular, { discountId: id, motivo: "m".repeat(501) }), "INVALID_INPUT", MSG.motivoDesc);
    await f.as("mozo").mutation(api.anular, { discountId: id, motivo: "  me equivoqué " });
    expect(await cuenta(f, mesa3)).toMatchObject({ descuentos: 0, saldo: 300000 });
    await rechazado(f, () => f.as("mozo").mutation(api.anular, { discountId: id }), "INVALID_TRANSITION");
  });

  it("a discount over lo ya pagado cannot be voided, and a discount cannot go on a paid order", async () => {
    const s = await escena();
    const { f, c, mesa3 } = s;
    const o = await enviar(f, mesa3, [flan(c)]);
    const { id } = await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { valor: 10 }));
    await pagarPedido(f, o, 270000);
    await rechazado(f, () => f.as("mozo").mutation(api.anular, { discountId: id }), "CONFLICT", MSG.anularPagado);
    const lista = await f.as("mozo").query(api.deSesion, { mesaId: mesa3 });
    expect(lista[0].anulable).toBe(false);
  });

  it("a discount of a CLOSED table cannot be voided (the closed bill stays as it was)", async () => {
    const s = await escena();
    await enviar(s.f, s.mesa3, [flan(s.c)]);
    const { id } = await s.f.as("mozo").mutation(api.aplicar, base(s.mesa3, s.f.users.dueno, { valor: 50 }));
    await s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId, motivo: "se fueron" });
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.anular, { discountId: id }), "CONFLICT", MSG.sinSesion);
  });

  it("over the waiter's limit a discount waits for approval and counts for nothing; the waiter cannot approve it, the encargado can", async () => {
    const { f, c, mesa3 } = await escena();
    await enviar(f, mesa3, [flan(c), agua(c)]);
    await f.as("dueno").mutation(api.guardarLimites, { activo: true, roles: [{ rol: "mozo", porcentajeMax: 10 }] });
    const dentro = await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { valor: 10 }));
    const { id } = await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { valor: 50, motivo: "VIP" }));
    const lista = await f.as("mozo").query(api.deSesion, { mesaId: mesa3 });
    expect(lista.map((x) => x.estado)).toEqual(["aplicado", "pendiente_aprobacion"]);
    expect(dentro.id).toBeDefined();
    const b = await cuenta(f, mesa3);
    expect(b.descuentos).toBe(45000);
    identidad(b);
    await rechazado(f, () => f.as("mozo").mutation(api.aprobar, { discountId: id }), "FORBIDDEN", MSG.noPermission);
    await rechazado(f, () => f.as("mozo").mutation(api.rechazar, { discountId: id }), "FORBIDDEN", MSG.noPermission);
    await f.as("encargado").mutation(api.aprobar, { discountId: id });
    identidad(await cuenta(f, mesa3));
    await rechazado(f, () => f.as("encargado").mutation(api.aprobar, { discountId: id }), "INVALID_TRANSITION");
  });

  it("an approval that arrives after the table was closed is rejected, and the pending discount stays pending", async () => {
    const s = await escena();
    await enviar(s.f, s.mesa3, [flan(s.c)]);
    await s.f.as("dueno").mutation(api.guardarLimites, { activo: true, roles: [{ rol: "mozo", porcentajeMax: 10 }] });
    const { id } = await s.f.as("mozo").mutation(api.aplicar, base(s.mesa3, s.f.users.dueno, { valor: 50 }));
    await cerrarConMotivo(s);
    await rechazado(s.f, () => s.f.as("encargado").mutation(api.aprobar, { discountId: id }), "CONFLICT", MSG.sinSesion);
  });

  it("discounts on a free / closed table: the list reads empty and loading is CONFLICT", async () => {
    const s = await escena();
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.aplicar, base(s.mesa5, s.f.users.dueno)), "CONFLICT", MSG.sinSesion);
    expect(await s.f.as("mozo").query(api.deSesion, { mesaId: s.mesa5 })).toEqual([]);
  });
});

/* ----------------------------------------------------------------------------------------------- */
/* 7. Cobros                                                                                       */
/* ----------------------------------------------------------------------------------------------- */

describe("S1 S2 cobros: collecting by hand", () => {
  it("collects the whole saldo with each medio: an approved payment, saldo 0, pagada, identity, audited, listed", async () => {
    for (const medio of ["efectivo", "transferencia", "tarjeta"] as const) {
      const s = await escena();
      await con10000(s);
      const r = await cobrar(s, { medio });
      expect(r).toMatchObject({ monto: 1000000, propina: 0, total: 1000000 });
      const e = await estadoPago(s);
      expect(e).toMatchObject({ saldo: 0, pagada: true, enProceso: 0 });
      const b = await cuenta(s.f, s.mesa3);
      expect(b).toMatchObject({ consumo: 1000000, pagado: 1000000, saldo: 0 });
      identidad(b);
      const [pago] = await pagosDe(s.f);
      expect(pago).toMatchObject({ estado: "approved", medio, registradoPor: s.f.users.mozo });
      const lista = (await s.f.as("mozo").query(api.cobrosDeMesa, { mesaId: s.mesa3 }))!;
      expect(lista).toMatchObject([{ estado: "approved", monto: 1000000, medio }]);
      const filas = await s.f.t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).filter((x) => x.accion === "payments.register"));
      expect(filas).toHaveLength(1);
    }
  });

  it("double tap with the same clave charges once and returns the first payment", async () => {
    const s = await escena();
    await con10000(s);
    const k = clavePago();
    const a = await cobrar(s, { clave: k });
    const b = await cobrar(s, { clave: k });
    expect(b.pagoId).toBe(a.pagoId);
    expect(await pagosDe(s.f)).toHaveLength(1);
    identidad(await cuenta(s.f, s.mesa3));
  });

  it("two waiters charging the whole saldo at once with different claves: one charge, the other 'sin saldo', never charged twice", async () => {
    const s = await escena();
    await con10000(s);
    const r = await Promise.allSettled([cobrar(s, {}, "mozo"), cobrar(s, {}, "encargado")]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const pagos = await pagosDe(s.f);
    expect(pagos).toHaveLength(1);
    expect(pagos.reduce((a, p) => a + p.monto, 0)).toBe(1000000);
    identidad(await cuenta(s.f, s.mesa3));
  });

  it("anti-tontos: paying more than the saldo, zero, negative, decimal or NaN is rejected and no payment is created", async () => {
    const s = await escena();
    await con10000(s);
    await rechazado(s.f, () => cobrar(s, { forma: "monto", monto: 1000001 }), "INVALID_INPUT", MSG.superaSaldo("$ 10.000,00"));
    for (const monto of [0, -500, 10.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      await rechazado(s.f, () => cobrar(s, { forma: "monto", monto }), "INVALID_INPUT", MSG.montoPago);
    }
    await rechazado(s.f, () => cobrar(s, { forma: "monto" }), "INVALID_INPUT", MSG.montoPago);
    expect(await pagosDe(s.f)).toEqual([]);
  });

  it("a partial amount then 'todo' collects exactly what is left; the next collection is 'sin saldo'", async () => {
    const s = await escena();
    await con10000(s);
    await cobrar(s, { forma: "monto", monto: 250000 });
    expect(await estadoPago(s)).toMatchObject({ saldo: 750000, pagada: false });
    const r = await cobrar(s, {});
    expect(r.monto).toBe(750000);
    await rechazado(s.f, () => cobrar(s, { forma: "monto", monto: 1 }), "CONFLICT", MSG.sinSaldo);
    await rechazado(s.f, () => cobrar(s, {}), "CONFLICT", MSG.sinSaldo);
    identidad(await cuenta(s.f, s.mesa3));
  });

  it("a table with no consumption has nothing to collect", async () => {
    const s = await escena();
    await rechazado(s.f, () => cobrar(s), "CONFLICT", MSG.sinSaldo);
  });

  it("paying a closed or a free table is CONFLICT 'La mesa no está abierta.'", async () => {
    const s = await escena();
    await con10000(s);
    await cerrarConMotivo(s);
    await rechazado(s.f, () => cobrar(s), "CONFLICT", MSG.sinSesion);
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.cobrarManual, { mesaId: s.mesa5, medio: "efectivo", clave: clavePago(), forma: "todo" }), "CONFLICT", MSG.sinSesion);
  });

  it("anti-tontos: tip negative, decimal, NaN, above 100 % of the amount are rejected; a valid tip is kept apart from the saldo", async () => {
    const s = await escena();
    await con10000(s);
    await rechazado(s.f, () => cobrar(s, { propina: -100 }), "INVALID_INPUT", MSG.propinaNeg);
    for (const propina of [10.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      await rechazado(s.f, () => cobrar(s, { propina }), "INVALID_INPUT", MSG.propinaInv);
    }
    await rechazado(s.f, () => cobrar(s, { propina: 1000001 }), "INVALID_INPUT", MSG.propinaMax);
    const r = await cobrar(s, { propina: 100000 });
    expect(r).toMatchObject({ monto: 1000000, propina: 100000, total: 1100000 });
    const b = await cuenta(s.f, s.mesa3);
    expect(b).toMatchObject({ pagado: 1000000, saldo: 0 });
    identidad(b);
  });

  it("anti-tontos: a malformed or too-long clave is rejected", async () => {
    const s = await escena();
    await con10000(s);
    for (const k of ["", "corta", "con espacios en la clave 1234", "x".repeat(65)]) {
      await rechazado(s.f, () => cobrar(s, { clave: k }), "INVALID_INPUT", MSG.clavePago);
    }
  });

  it("a medio outside efectivo / transferencia / tarjeta (mercadopago, invented) is rejected before anything is written", async () => {
    const s = await escena();
    await con10000(s);
    await rechazadoSiempre(s.f, () => cobrar(s, { medio: "mercadopago" }));
    await rechazadoSiempre(s.f, () => cobrar(s, { medio: "bitcoin" }));
  });

  it("equal parts: $ 10.000 among 3 charges 3.333,34 + 3.333,33 + 3.333,33, and a fourth part is rejected", async () => {
    const s = await escena();
    await con10000(s);
    await rechazado(s.f, () => cobrar(s, { forma: "partes" }), "INVALID_INPUT", MSG.sinDivision);
    expect(await s.f.as("mozo").mutation(api.dividirMesa, { mesaId: s.mesa3, partes: 3 })).toMatchObject({ partes: 3 });
    const p1 = await cobrar(s, { forma: "partes" });
    const p2 = await cobrar(s, { forma: "partes" });
    const p3 = await cobrar(s, { forma: "partes" });
    expect([p1.monto, p2.monto, p3.monto]).toEqual([333334, 333333, 333333]);
    await rechazado(s.f, () => cobrar(s, { forma: "partes" }), "CONFLICT", MSG.sinSaldo);
    expect(await cuenta(s.f, s.mesa3)).toMatchObject({ pagado: 1000000, saldo: 0 });
  });

  it("anti-tontos: dividing in 0, 1, 31, decimal or more parts than comensales is rejected; once a part is paid the division is fixed", async () => {
    const s = await escenaChica();
    await con10000(s);
    for (const partes of [0, 1, -3, 31, 2.5, Number.NaN]) {
      await rechazado(s.f, () => s.f.as("mozo").mutation(api.dividirMesa, { mesaId: s.mesa3, partes }), "INVALID_INPUT", MSG.partes);
    }
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.dividirMesa, { mesaId: s.mesa3, partes: 4 }), "INVALID_INPUT", "La mesa tiene 3 comensales: se puede dividir en 3 como máximo.");
    await s.f.as("mozo").mutation(api.dividirMesa, { mesaId: s.mesa3, partes: 3 });
    await cobrar(s, { forma: "partes" });
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.dividirMesa, { mesaId: s.mesa3, partes: 2 }), "CONFLICT", MSG.divisionFija);
  });

  it("the quote of the waiter equals what is charged (same form), tip kept apart", async () => {
    const s = await escena();
    await con10000(s);
    const q = (await s.f.as("mozo").query(api.cotizarMesa, { mesaId: s.mesa3, forma: "monto", monto: 123400, propina: 5000 }))!;
    expect(q).toMatchObject({ monto: 123400, propina: 5000, total: 128400 });
    const r = await cobrar(s, { forma: "monto", monto: 123400, propina: 5000 });
    expect(r).toMatchObject({ monto: q.monto, propina: q.propina, total: q.total });
    expect(await s.f.as("mozo").query(api.cotizarMesa, { mesaId: "basura", forma: "todo" })).toBeNull();
  });

  it("by items: the same item twice, a bad fraction, an item of another table, a voided item and an empty selection are rejected", async () => {
    const s = await escena();
    const { f, c, mesa3, mesa5 } = s;
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 2 });
    const o5 = await enviar(f, mesa5, [flan(c)]);
    const [ajeno] = await itemsDe(f, o5);
    const { items } = await con10000(s);
    const sel = (...x: Args[]) => ({ forma: "items", seleccion: x });
    const entero = (itemId: Id<"orderItems">) => ({ itemId, numerador: 1, denominador: 1 });
    await rechazado(f, () => cobrar(s, sel(entero(items[0]._id), entero(items[0]._id))), "INVALID_INPUT", MSG.repetido);
    for (const [n, dn] of [[0, 2], [3, 2], [1, 11], [1, 0], [2, 1], [0.5, 2]]) {
      await rechazado(f, () => cobrar(s, sel({ itemId: items[0]._id, numerador: n, denominador: dn })), "INVALID_INPUT", MSG.fraccion);
    }
    await rechazado(f, () => cobrar(s, sel(entero(ajeno._id))), "INVALID_INPUT", MSG.ajeno);
    await rechazado(f, () => cobrar(s, { forma: "items", seleccion: [] }), "INVALID_INPUT", "Elegí al menos un ítem.");
    await f.as("encargado").mutation(api.anularItem, { itemId: items[1]._id, motivo: "x" });
    const e = await datosDeError(() => cobrar(s, sel(entero(items[1]._id))));
    expect(e).toMatchObject({ code: "CONFLICT", message: MSG.tomados });
    expect(await pagosDe(f)).toEqual([]);
  });

  it("by items: paying one item and then selecting it again is 'tomado'; the saldo and the identity hold", async () => {
    const s = await escena();
    const { items } = await con10000(s);
    await cobrar(s, { forma: "items", seleccion: [{ itemId: items[0]._id, numerador: 1, denominador: 1 }] });
    expect(await estadoPago(s)).toMatchObject({ saldo: 150000 });
    const antes = await todo(s.f);
    const e = await datosDeError(() => cobrar(s, { forma: "items", seleccion: [{ itemId: items[0]._id, numerador: 1, denominador: 1 }] }));
    expect(e).toMatchObject({ code: "CONFLICT", message: MSG.tomados });
    expect(await todo(s.f)).toEqual(antes);
    identidad(await cuenta(s.f, s.mesa3));
  });

  it("by person: charging without choosing a person is rejected; a person pays exactly their share, then owes nothing", async () => {
    const s = await escenaChica();
    const { f, mesa3 } = s;
    const { items } = await con10000(s);
    const { id: ana } = await f.as("mozo").mutation(api.personaCrear, { mesaId: mesa3, nombre: "Ana" });
    const { id: beto } = await f.as("mozo").mutation(api.personaCrear, { mesaId: mesa3, nombre: "Beto" });
    await f.as("mozo").mutation(api.personaAsignar, { mesaId: mesa3, itemId: items[0]._id, personaIds: [ana] });
    await f.as("mozo").mutation(api.personaAsignar, { mesaId: mesa3, itemId: items[1]._id, personaIds: [beto] });
    await rechazado(f, () => cobrar(s, { forma: "persona" }), "INVALID_INPUT", MSG.sinPersona);
    const r = await cobrar(s, { forma: "persona", personaId: ana });
    expect(r.monto).toBe(850000);
    const e = await datosDeError(() => cobrar(s, { forma: "persona", personaId: ana }));
    expect(e.code === "CONFLICT" || e.code === "INVALID_INPUT").toBe(true);
    expect(await estadoPago(s)).toMatchObject({ saldo: 150000 });
    identidad(await cuenta(f, mesa3));
  });

  it("annulling a manual payment: the waiter cannot; the encargado needs a motivo (≤ 500), restores the saldo; twice is idempotent", async () => {
    const s = await escena();
    await con10000(s);
    const r = await cobrar(s);
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.anularCobro, { pagoId: r.pagoId, motivo: "me equivoqué" }), "FORBIDDEN", MSG.noPermission);
    await rechazado(s.f, () => s.f.as("encargado").mutation(api.anularCobro, { pagoId: r.pagoId, motivo: "  " }), "INVALID_INPUT", MSG.anulMotivo);
    await rechazado(s.f, () => s.f.as("encargado").mutation(api.anularCobro, { pagoId: r.pagoId, motivo: "m".repeat(501) }), "INVALID_INPUT", MSG.anulMotivoMax);
    expect(await s.f.as("encargado").mutation(api.anularCobro, { pagoId: r.pagoId, motivo: "cobré mal" })).toMatchObject({ yaAnulado: false });
    const b = await cuenta(s.f, s.mesa3);
    expect(b).toMatchObject({ pagado: 0, saldo: 1000000 });
    identidad(b);
    expect(await s.f.as("encargado").mutation(api.anularCobro, { pagoId: r.pagoId, motivo: "otra vez" })).toMatchObject({ yaAnulado: true });
    const lista = (await s.f.as("mozo").query(api.cobrosDeMesa, { mesaId: s.mesa3 }))!;
    expect(lista.map((x) => x.estado)).toEqual(["annulled"]);
  });

  it("an annulment on a closed table is rejected, and the closed bill stays as it was", async () => {
    const s = await escena();
    await con10000(s);
    const r = await cobrar(s);
    await s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId });
    await rechazado(s.f, () => s.f.as("encargado").mutation(api.anularCobro, { pagoId: r.pagoId, motivo: "tarde" }), "CONFLICT", MSG.sinSesion);
  });

  it("legacy comandas:cobrar (whole saldo): double tap with the same clave charges once; without clave the 2nd tap is 'sin saldo'", async () => {
    const s = await escena();
    await con10000(s);
    const k = clavePago();
    const a = await s.f.as("mozo").mutation(api.cobrarViejo, { mesaId: s.mesa3, medio: "efectivo", clave: k });
    const b = await s.f.as("mozo").mutation(api.cobrarViejo, { mesaId: s.mesa3, medio: "efectivo", clave: k });
    expect(a).toEqual(b);
    expect(await pagosDe(s.f)).toHaveLength(1);
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.cobrarViejo, { mesaId: s.mesa3, medio: "efectivo" }), "CONFLICT", MSG.sinSaldo);
  });

  it("voiding an item after a PARTIAL payment leaves a visible credit, never hides it: the identity still holds", async () => {
    const s = await escena();
    const { items } = await con10000(s);
    await cobrar(s, { forma: "monto", monto: 900000 });
    await s.f.as("encargado").mutation(api.anularItem, { itemId: items[0]._id, motivo: "mala atención" });
    const b = await cuenta(s.f, s.mesa3);
    expect(b.consumo).toBe(150000);
    expect(b.saldo).toBe(-750000);
    identidad(b);
  });
});

/* ----------------------------------------------------------------------------------------------- */
/* 8. Pedidos de pago de los comensales                                                            */
/* ----------------------------------------------------------------------------------------------- */

describe("S1 S2 diner payment requests answered by the waiter", () => {
  async function conPedido() {
    const s = await escena();
    await con10000(s);
    const diner = await unirse(s.f, s.qr, s.sessionId, "dispositivo-a-0001");
    const r = await s.f.t.mutation(api.pedirPago, { ...diner, medio: "efectivo", forma: "todo", clave: clavePago() });
    return { s, diner, pagoId: r.pagoId };
  }

  it("'Cobrado' approves it once (second tap: yaCobrado), closes the call and keeps the identity", async () => {
    const { s, pagoId } = await conPedido();
    expect(await s.f.as("mozo").query(api.salonMesas, {}).then((m) => m.find((x) => x._id === s.mesa3)!.sesion!.llamados)).toBe(1);
    expect((await s.f.as("mozo").mutation(api.confirmarPedido, { pagoId })).yaCobrado).toBe(false);
    expect((await s.f.as("mozo").mutation(api.confirmarPedido, { pagoId })).yaCobrado).toBe(true);
    expect(await pagosDe(s.f)).toHaveLength(1);
    const b = await cuenta(s.f, s.mesa3);
    expect(b).toMatchObject({ pagado: 1000000, saldo: 0, enProceso: 0 });
    identidad(b);
  });

  it("'Cancelar' frees the hold; cancelling twice is idempotent; confirming a cancelled one or cancelling a collected one is CONFLICT", async () => {
    const { s, pagoId } = await conPedido();
    expect((await estadoPago(s)).enProceso).toBeGreaterThan(0);
    expect((await s.f.as("mozo").mutation(api.cancelarPedido, { pagoId })).yaCancelado).toBe(false);
    expect((await s.f.as("mozo").mutation(api.cancelarPedido, { pagoId })).yaCancelado).toBe(true);
    expect(await estadoPago(s)).toMatchObject({ enProceso: 0, saldo: 1000000 });
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.confirmarPedido, { pagoId }), "CONFLICT", MSG.yaCancelado);
    const otro = await conPedido();
    await otro.s.f.as("mozo").mutation(api.confirmarPedido, { pagoId: otro.pagoId });
    await rechazado(otro.s.f, () => otro.s.f.as("mozo").mutation(api.cancelarPedido, { pagoId: otro.pagoId }), "CONFLICT", MSG.yaCobradoPedido);
  });

  it("while a diner request is pending, 'Cobrar todo' by hand is refused (money in process) and nothing is charged twice", async () => {
    const { s } = await conPedido();
    await rechazado(s.f, () => cobrar(s), "CONFLICT", MSG.enProceso);
    await rechazado(s.f, () => cobrar(s, { forma: "monto", monto: 1 }), "CONFLICT", MSG.sinSaldo);
    expect(await pagosDe(s.f)).toHaveLength(1);
  });

  it("the kitchen role cannot answer a payment request", async () => {
    const { s, pagoId } = await conPedido();
    await rechazado(s.f, () => s.f.as("cocina").mutation(api.confirmarPedido, { pagoId }), "FORBIDDEN", MSG.noPermission);
    await rechazado(s.f, () => s.f.as("cocina").mutation(api.cancelarPedido, { pagoId }), "FORBIDDEN", MSG.noPermission);
  });

  it("a request of a table that closed meanwhile cannot be collected", async () => {
    const s = await escena();
    await con10000(s);
    const diner = await unirse(s.f, s.qr, s.sessionId, "dispositivo-a-0001");
    const r = await s.f.t.mutation(api.pedirPago, { ...diner, medio: "efectivo", forma: "todo", clave: clavePago() });
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId, motivo: "x" }), "CONFLICT", MSG.cierreEnCurso);
    await s.f.as("mozo").mutation(api.cancelarPedido, { pagoId: r.pagoId });
    await s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId, motivo: "x" });
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.confirmarPedido, { pagoId: r.pagoId }), "CONFLICT", MSG.yaCancelado);
  });
});

/* ----------------------------------------------------------------------------------------------- */
/* 9. Llamados                                                                                     */
/* ----------------------------------------------------------------------------------------------- */

describe("S1 S2 waiter calls: 'Voy'", () => {
  it("'Voy' closes every active call of the table as atendido, records who / when, and a second tap is a no-op", async () => {
    const s = await escena();
    const diner = await unirse(s.f, s.qr, s.sessionId, "dispositivo-a-0001");
    const otro = await unirse(s.f, s.qr, s.sessionId, "dispositivo-b-0002");
    await s.f.t.mutation(api.llamar, { ...diner, motivo: "pedir_cuenta" });
    await s.f.t.mutation(api.llamar, { ...otro, motivo: "necesito_algo" });
    const card = (await s.f.as("mozo").query(api.salonMesas, {})).find((m) => m._id === s.mesa3)!;
    expect(card.sesion!.llamados).toBe(2);
    vi.setSystemTime(AHORA + 45_000);
    expect(await s.f.as("mozo").mutation(api.voyMesa, { sessionId: s.sessionId })).toEqual({ atendidos: 2 });
    const filas = await s.f.t.run((ctx) => ctx.db.query("waiterCalls").collect());
    expect(filas.every((l) => l.estado === "atendido" && l.atendidoPor === s.f.users.mozo && l.msHastaVoy! >= 44_000)).toBe(true);
    expect(await s.f.as("encargado").mutation(api.voyMesa, { sessionId: s.sessionId })).toEqual({ atendidos: 0 });
    expect((await s.f.t.query(api.propios, diner))![0].estado).toBe("atendido");
  });

  it("two waiters tapping 'Voy' together: nobody fails and every call is atendido once", async () => {
    const s = await escena();
    const diner = await unirse(s.f, s.qr, s.sessionId, "dispositivo-a-0001");
    await s.f.t.mutation(api.llamar, { ...diner, motivo: "quiero_pedir" });
    const r = await Promise.allSettled([s.f.as("mozo").mutation(api.voyMesa, { sessionId: s.sessionId }), s.f.as("encargado").mutation(api.voyMesa, { sessionId: s.sessionId })]);
    expect(r.every((x) => x.status === "fulfilled")).toBe(true);
    expect((await s.f.t.run((ctx) => ctx.db.query("waiterCalls").collect())).map((l) => l.estado)).toEqual(["atendido"]);
  });

  it("'Voy' on a table with no call is a harmless no-op; on a closed table it is INVALID_TRANSITION and nothing changes", async () => {
    const s = await escena();
    expect(await s.f.as("mozo").mutation(api.voyMesa, { sessionId: s.sessionId })).toEqual({ atendidos: 0 });
    await cerrarConMotivo(s);
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.voyMesa, { sessionId: s.sessionId }), "INVALID_TRANSITION", MSG.cerrada);
  });

  it("the card shows the motivos of the active calls and the diner can call again after 'Voy'", async () => {
    const s = await escena();
    const diner = await unirse(s.f, s.qr, s.sessionId, "dispositivo-a-0001");
    await s.f.t.mutation(api.llamar, { ...diner, motivo: "otro", texto: "Una silla de bebé" });
    const card = (await s.f.as("mozo").query(api.salonMesas, {})).find((m) => m._id === s.mesa3)!;
    expect(card.sesion).toMatchObject({ llamados: 1, llamadosMotivos: [{ motivo: "otro", texto: "Una silla de bebé" }] });
    await s.f.as("mozo").mutation(api.voyMesa, { sessionId: s.sessionId });
    vi.setSystemTime(AHORA + 31_000);
    expect(await s.f.t.mutation(api.llamar, { ...diner, motivo: "otro", texto: "Una silla de bebé" })).toMatchObject({ ok: true });
  });
});

/* ----------------------------------------------------------------------------------------------- */
/* 10. Personas ("a nombre de")                                                                    */
/* ----------------------------------------------------------------------------------------------- */

describe("S1 S2 people of the table ('A nombre de')", () => {
  it("adds people (trimmed), rejects empty / 31-char / repeated (any case) names and more names than comensales", async () => {
    const s = await escenaChica();
    const { f, mesa3 } = s;
    await f.as("mozo").mutation(api.personaCrear, { mesaId: mesa3, nombre: "  Ana  " });
    expect((await f.t.run((ctx) => ctx.db.query("sessionPersons").collect())).map((p) => p.nombre)).toEqual(["Ana"]);
    await rechazado(f, () => f.as("mozo").mutation(api.personaCrear, { mesaId: mesa3, nombre: "   " }), "INVALID_INPUT", MSG.personaVacio);
    await rechazado(f, () => f.as("mozo").mutation(api.personaCrear, { mesaId: mesa3, nombre: "n".repeat(31) }), "INVALID_INPUT", MSG.personaLargo);
    await rechazado(f, () => f.as("mozo").mutation(api.personaCrear, { mesaId: mesa3, nombre: "ANA" }), "CONFLICT", MSG.personaRepetida);
    await f.as("mozo").mutation(api.personaCrear, { mesaId: mesa3, nombre: "Beto" });
    await f.as("mozo").mutation(api.personaCrear, { mesaId: mesa3, nombre: "Cande" });
    await rechazado(f, () => f.as("mozo").mutation(api.personaCrear, { mesaId: mesa3, nombre: "Dani" }), "CONFLICT", "Ya hay tantos nombres como comensales (3): pedí que se suba la cantidad de comensales de la mesa.");
  });

  it("a comanda 'a nombre de' a name creates the person once and reuses it; an id of another table's person is rejected", async () => {
    const s = await escenaChica();
    const { f, c, mesa3, mesa5 } = s;
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 3 });
    const ajena = (await f.as("mozo").mutation(api.personaCrear, { mesaId: mesa5, nombre: "Zoe" })).id;
    await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: clave(), persona: { nombre: "Ana" }, items: [flan(c)] });
    await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: clave(), persona: { nombre: "ana" }, items: [agua(c)] });
    const delaMesa = (await f.t.run((ctx) => ctx.db.query("sessionPersons").collect())).filter((p) => p.sessionId === s.sessionId);
    expect(delaMesa.map((p) => p.nombre)).toEqual(["Ana"]);
    await rechazado(f, () => f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: clave(), persona: { id: ajena }, items: [flan(c)] }), "INVALID_INPUT", MSG.personaAjena);
    await rechazado(f, () => f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: clave(), persona: { nombre: "  " }, items: [flan(c)] }), "INVALID_INPUT", MSG.personaVacio);
  });

  it("assigning: a voided, a paid or an item of another table is rejected; a person of another table is rejected", async () => {
    const s = await escenaChica();
    const { f, c, mesa3, mesa5 } = s;
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 3 });
    const zoe = (await f.as("mozo").mutation(api.personaCrear, { mesaId: mesa5, nombre: "Zoe" })).id;
    const ana = (await f.as("mozo").mutation(api.personaCrear, { mesaId: mesa3, nombre: "Ana" })).id;
    const o5 = await enviar(f, mesa5, [flan(c)]);
    const [ajeno] = await itemsDe(f, o5);
    const { items } = await con10000(s);
    await rechazado(f, () => f.as("mozo").mutation(api.personaAsignar, { mesaId: mesa3, itemId: items[0]._id, personaIds: [zoe] }), "INVALID_INPUT", MSG.personaAjena);
    await rechazado(f, () => f.as("mozo").mutation(api.personaAsignar, { mesaId: mesa3, itemId: ajeno._id, personaIds: [ana] }), "NOT_FOUND");
    await f.as("encargado").mutation(api.anularItem, { itemId: items[1]._id, motivo: "x" });
    await rechazado(f, () => f.as("mozo").mutation(api.personaAsignar, { mesaId: mesa3, itemId: items[1]._id, personaIds: [ana] }), "CONFLICT", "Ese ítem está anulado: no se le puede asignar a nadie.");
    await cobrar(s, { forma: "items", seleccion: [{ itemId: items[0]._id, numerador: 1, denominador: 1 }] });
    await rechazado(f, () => f.as("mozo").mutation(api.personaAsignar, { mesaId: mesa3, itemId: items[0]._id, personaIds: [ana] }), "CONFLICT", "Ese ítem ya está pagado, total o parcialmente: no se puede cambiar a quién se le asigna.");
  });

  it("assigning with a stale 'esperado' list (somebody else changed it) is CONFLICT and keeps the other waiter's change", async () => {
    const s = await escenaChica();
    const { f, mesa3 } = s;
    const { items } = await con10000(s);
    const ana = (await f.as("mozo").mutation(api.personaCrear, { mesaId: mesa3, nombre: "Ana" })).id;
    const beto = (await f.as("mozo").mutation(api.personaCrear, { mesaId: mesa3, nombre: "Beto" })).id;
    await f.as("mozo").mutation(api.personaAsignar, { mesaId: mesa3, itemId: items[0]._id, personaIds: [ana] });
    await rechazado(f, () => f.as("encargado").mutation(api.personaAsignar, { mesaId: mesa3, itemId: items[0]._id, personaIds: [beto], esperado: [] }), "CONFLICT", "Alguien cambió de quién es este ítem; revisalo.");
    expect((await itemDoc(f, items[0]._id))!.personaIds).toEqual([ana]);
  });
});

/* ----------------------------------------------------------------------------------------------- */
/* 11. Reservas y anfitrión                                                                        */
/* ----------------------------------------------------------------------------------------------- */

describe("S1 S2 reservations on the table and the host benefit", () => {
  async function conReserva() {
    const s = await escena();
    await configurar(s.f);
    const nueva = async (over: Args = {}) => (await s.f.as("encargado").mutation(panel.crear, { ...RESERVA, ...over })).id as Id<"reservations">;
    return { ...s, nueva };
  }

  it("lists today's reservations without phone for the waiter; links one at open time; the same reservation cannot be linked twice", async () => {
    const s = await conReserva();
    const r = await s.nueva();
    expect((await s.f.as("mozo").query(api.delDia, {})).map((x) => x.id)).toEqual([r]);
    expect(JSON.stringify(await s.f.as("mozo").query(api.delDia, {}))).not.toContain("telefono");
    const { sessionId } = await s.f.as("mozo").mutation(api.abrir, { mesaId: s.mesa5, comensales: 4, reservaId: r });
    expect((await sesionDe(s.f, sessionId))!.reservaId).toBe(r);
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.asociar, { sessionId: s.sessionId, reservationId: r }), "CONFLICT", MSG.resYaAsociada);
    expect(await s.f.as("mozo").query(api.delDia, {})).toEqual([]);
  });

  it("opening with a reservation that cannot be linked rejects the whole opening (no orphan session)", async () => {
    const s = await conReserva();
    const manana = await s.nueva({ fecha: "2026-11-20" });
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.abrir, { mesaId: s.mesa5, comensales: 4, reservaId: manana }), "CONFLICT", MSG.resOtroDia);
    const cancelada = await s.nueva({ nombre: "Cande Cancelada", telefono: "11 4444-0002" });
    await s.f.as("encargado").mutation(panel.cancelar, { reservationId: cancelada });
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.abrir, { mesaId: s.mesa5, comensales: 4, reservaId: cancelada }), "INVALID_TRANSITION", "Solo se puede asociar una reserva confirmada.");
  });

  it("a table can hold one reservation; it can be removed until the host benefit is applied", async () => {
    const s = await conReserva();
    const r1 = await s.nueva();
    const r2 = await s.nueva({ nombre: "Beto Gómez", telefono: "11 4444-0001", personas: 6 });
    await s.f.as("mozo").mutation(api.asociar, { sessionId: s.sessionId, reservationId: r1 });
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.asociar, { sessionId: s.sessionId, reservationId: r2 }), "CONFLICT", MSG.resMesaConReserva);
    await s.f.as("mozo").mutation(api.desasociar, { sessionId: s.sessionId });
    await s.f.as("mozo").mutation(api.asociar, { sessionId: s.sessionId, reservationId: r2 });
    expect((await sesionDe(s.f, s.sessionId))!.reservaId).toBe(r2);
  });

  it("host benefit: needs a reservation, 5+ presentes and items; applies once at 100 %; blocks removing the reservation", async () => {
    const s = await conReserva();
    const { f, mesa3, sessionId } = s;
    const o = await enviar(f, mesa3, [flan(s.c), agua(s.c)]);
    const [a, b] = await itemsDe(f, o);
    const args = (extra: Args = {}) => ({ mesaId: mesa3, clave: clave(), presentes: 6, itemIds: [a._id], ...extra });
    await rechazado(f, () => f.as("mozo").mutation(api.aplicarAnfitrion, args()), "CONFLICT", MSG.anfSinReserva);
    await f.as("mozo").mutation(api.asociar, { sessionId, reservationId: await s.nueva() });
    await rechazado(f, () => f.as("mozo").mutation(api.aplicarAnfitrion, args({ presentes: 4 })), "INVALID_INPUT", MSG.anfPresentes);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicarAnfitrion, args({ presentes: 51 })), "INVALID_INPUT", MSG.anfPresentes);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicarAnfitrion, args({ itemIds: [] })), "INVALID_INPUT", MSG.anfSinItems);
    const ok = await f.as("mozo").mutation(api.aplicarAnfitrion, args({ itemIds: [a._id, a._id] }));
    expect(ok.ids).toHaveLength(1);
    const bill = await cuenta(f, mesa3);
    expect(bill.descuentos).toBe(300000);
    identidad(bill);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicarAnfitrion, args({ itemIds: [b._id] })), "CONFLICT", MSG.anfYa);
    await rechazado(f, () => f.as("mozo").mutation(api.desasociar, { sessionId }), "CONFLICT", MSG.resQuitarAnfitrion);
  });

  it("host benefit retried with the same clave returns the same discounts and never doubles", async () => {
    const s = await conReserva();
    const o = await enviar(s.f, s.mesa3, [flan(s.c)]);
    const [a] = await itemsDe(s.f, o);
    await s.f.as("mozo").mutation(api.asociar, { sessionId: s.sessionId, reservationId: await s.nueva() });
    const args = { mesaId: s.mesa3, clave: clave(), presentes: 5, itemIds: [a._id] };
    const x = await s.f.as("mozo").mutation(api.aplicarAnfitrion, args);
    const y = await s.f.as("mozo").mutation(api.aplicarAnfitrion, args);
    expect(y.ids).toEqual(x.ids);
    expect(await s.f.t.run((ctx) => ctx.db.query("discounts").collect())).toHaveLength(1);
  });
});

/* ----------------------------------------------------------------------------------------------- */
/* 12. Stale ids of a closed session: nothing writes into history                                  */
/* ----------------------------------------------------------------------------------------------- */

describe("S3 stale screens: a table closed under the waiter's feet", () => {
  it("every table-scoped waiter action on the closed table is rejected with a domain error and writes nothing", async () => {
    const s = await escena();
    const { items, orden } = await con10000(s);
    await cobrar(s, { forma: "monto", monto: 100000 });
    await s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId, motivo: "me voy" });
    const { f, mesa3, sessionId } = s;
    const acciones: [string, () => Promise<unknown>][] = [
      ["comandas:enviar", () => f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: clave(), items: [flan(s.c)] })],
      ["pagosMesa:cobrarManual", () => cobrar(s)],
      ["pagosMesa:dividirMesa", () => f.as("mozo").mutation(api.dividirMesa, { mesaId: mesa3, partes: 3 })],
      ["descuentos:aplicar", () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno))],
      ["mesas:cambiarComensales", () => f.as("mozo").mutation(api.cambiarComensales, { mesaId: mesa3, comensales: 4 })],
      ["personas:crear", () => f.as("mozo").mutation(api.personaCrear, { mesaId: mesa3, nombre: "Ana" })],
      ["mesas:cerrar", () => f.as("mozo").mutation(api.cerrar, { sessionId, motivo: "otra" })],
      ["llamados:voyMesa", () => f.as("mozo").mutation(api.voyMesa, { sessionId })],
      ["reservasMesa:desasociar", () => f.as("mozo").mutation(api.desasociar, { sessionId })],
    ];
    for (const [nombre, llamar] of acciones) {
      const antes = await todo(f);
      const e = await datosDeError(llamar);
      expect(["CONFLICT", "INVALID_TRANSITION", "INVALID_INPUT", "NOT_FOUND"], nombre).toContain(e.code);
      expect(await todo(f), nombre).toEqual(antes);
    }
    void items;
    void orden;
  });

  it("a stale screen's 'Cobrado' / 'Cancelar' on a payment that was already resolved never double-collects", async () => {
    const s = await escena();
    await con10000(s);
    const diner = await unirse(s.f, s.qr, s.sessionId, "dispositivo-a-0001");
    const r = await s.f.t.mutation(api.pedirPago, { ...diner, medio: "efectivo", forma: "todo", clave: clavePago() });
    await s.f.as("mozo").mutation(api.confirmarPedido, { pagoId: r.pagoId });
    await s.f.as("encargado").mutation(api.confirmarPedido, { pagoId: r.pagoId });
    expect((await pagosDe(s.f)).filter((p) => p.estado === "approved")).toHaveLength(1);
    expect(await cuenta(s.f, s.mesa3)).toMatchObject({ pagado: 1000000, saldo: 0 });
  });

  it("a table re-opened after a close does not inherit the previous bill, discounts, people or payments", async () => {
    const s = await escenaChica();
    const { f, c, mesa3 } = s;
    await enviar(f, mesa3, [flan(c)]);
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { valor: 20 }));
    await f.as("mozo").mutation(api.personaCrear, { mesaId: mesa3, nombre: "Ana" });
    await f.as("mozo").mutation(api.dividirMesa, { mesaId: mesa3, partes: 2 });
    await cerrarConMotivo(s);
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    expect(await cuenta(f, mesa3)).toMatchObject({ consumo: 0, descuentos: 0, pagado: 0, saldo: 0 });
    expect(await f.as("mozo").query(api.deSesion, { mesaId: mesa3 })).toEqual([]);
    expect((await estadoPago(s)).division).toBeNull();
    expect((await f.as("mozo").query(api.cobrosDeMesa, { mesaId: mesa3 }))).toEqual([]);
  });
});

/* ----------------------------------------------------------------------------------------------- */
/* 13. Money invariant across a long mixed flow                                                    */
/* ----------------------------------------------------------------------------------------------- */

describe("S1 S3 money invariant: consumo − descuentos = cobrado + en proceso + saldo", () => {
  it("holds after every step of a messy service: sends, discount, partial payments, void, annulment, diner request", async () => {
    const s = await escena();
    const { f, c, mesa3 } = s;
    const check = async () => identidad(await cuenta(f, mesa3));
    const o1 = await enviar(f, mesa3, [flan(c, 2), agua(c)]);
    await check();
    const o2 = await enviar(f, mesa3, [milanesa(c)]);
    await check();
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { valor: 15 }));
    await check();
    const p1 = await cobrar(s, { forma: "monto", monto: 500000, propina: 50000 });
    await check();
    const [flanItem] = await itemsDe(f, o1);
    await f.as("encargado").mutation(api.anularItem, { itemId: flanItem._id, motivo: "x" });
    await check();
    await f.as("encargado").mutation(api.anularCobro, { pagoId: p1.pagoId, motivo: "error de tipeo" });
    await check();
    const diner = await unirse(f, s.qr, s.sessionId, "dispositivo-a-0001");
    await f.t.mutation(api.pedirPago, { ...diner, medio: "tarjeta", forma: "monto", monto: 100000, clave: clavePago() });
    await check();
    await cobrar(s, { forma: "monto", monto: 100000 });
    await check();
    void o2;
    const e = await estadoPago(s);
    expect(e.saldo).toBeGreaterThan(0);
    expect(e.disponible).toBe(e.saldo - e.reservado > 0 ? e.disponible : 0);
  });
});
