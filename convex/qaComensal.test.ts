// @vitest-environment edge-runtime
/**
 * blindaje-qa T1 (phase 1, RED discovery): every option the diner (comensal) has, plus "anti-tontos"
 * cases (nonsense / abusive input a real person might send). Tests named `BUG: ...` are expected to FAIL
 * today: they are the evidence of a bug. The rest pin behavior that already holds.
 * Diner surface: carta pública, QR / acceso a la mesa, cuenta, personas, llamar mozo, pago en mesa,
 * reservas, take-away, viandas, customers, recibos, promos públicas.
 */
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { LLAMADOS_MSG } from "./_lib/llamados";
import { MESAS_MSG } from "./_lib/mesas";
import { PAGOS_MESA_MSG } from "./_lib/pagosMesa";
import { PAGOS_MESA_ONLINE_MSG } from "./_lib/pagosMesaPago";
import { MENSAJES_PAGO_ONLINE } from "./_lib/pagosOrden";
import { PEDIDO_MSG as PEDIDO_PAGO_MSG } from "./_lib/pagosMesaPedido";
import { LINEAS_MAX, PEDIDO_MSG } from "./_lib/pedidos";
import { PERSONAS_MSG } from "./_lib/personas";
import { PRIVACY_POLICY_VERSION } from "./_lib/privacy";
import { MENSAJES_RESERVA } from "./_lib/reservas";
import { MENSAJES_TAKE_AWAY } from "./_lib/takeaway";
import { MENSAJES_PEDIDO_TAKE_AWAY } from "./_lib/takeawayPedido";
import { MENSAJES_VIANDAS } from "./_lib/viandas";
import { expectError, expectRejectedUnchanged, setup, type Fixture } from "./_test/access.fixture";
import { carta } from "./_test/carta.helper";
import { cartaDePrueba, ordersOf, type Carta } from "./_test/orders.helper";
import { AHORA as AHORA_RESERVAS, CONFIG as CONFIG_RESERVAS, RESERVA, ar, configurar, panel, reservas, todas, avisos as avisosReserva } from "./_test/reservas.helper";

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);

// ───────────────────────────── function references ─────────────────────────────
type Division = { partes: number; pagadas: number; enCurso: number; faltan: number };
type EstadoPago = { saldo: number; disponible: number; reservado: number; enProceso: number; pagada: boolean; division: Division | null };
type Inicio = { ok: true; pagoId: Id<"payments">; monto: number; propina: number; total: number } | { ok: false; motivo: "saldo_cambio"; monto: number; mensaje: string };
type Crear = { ok: true; id: Id<"waiterCalls">; existente: boolean } | { ok: false; motivo: "muy_seguido"; mensaje: string; esperarMs: number };
type Cuenta = { consumo: number; descuentos: number; pagado: number; enProceso: number; saldo: number; items: { itemId: Id<"orderItems">; nombre: string; anulado?: boolean }[] } & Record<string, unknown>;

const api = {
  // staff helpers to build the scenario
  crearMesas: mut<{ ids: Id<"tables">[] }>("salon:crearMesas"),
  abrir: mut<{ sessionId: Id<"tableSessions"> }>("mesas:abrir"),
  cerrar: mut("mesas:cerrar"),
  aceptar: mut("mesas:aceptar"),
  rechazar: mut("mesas:rechazar"),
  revocar: mut("mesas:revocar"),
  enviar: mut<{ id: Id<"orders"> }>("comandas:enviar"),
  anularItem: mut("orders:anularItem"),
  voyMesa: mut<{ atendidos: number }>("llamados:voyMesa"),
  // diner: mesa
  porQr: qry<{ numero: number; abierta: boolean } | null>("mesas:porQr"),
  solicitar: mut<{ ok: true; token: string } | { ok: false; motivo: string; mensaje: string }>("mesas:solicitar"),
  estadoAcceso: qry<{ estado: string } | null>("mesas:estadoAcceso"),
  cuenta: qry<Cuenta | null>("mesas:cuenta"),
  sesion: qry<Record<string, unknown> | null>("mesas:sesion"),
  // diner: personas
  crearComensal: mut<{ id: Id<"sessionPersons"> }>("personas:crearComensal"),
  asignarComensal: mut<{ personaIds: Id<"sessionPersons">[] }>("personas:asignarComensal"),
  // diner: llamados
  llamar: mut<Crear>("llamados:crear"),
  cancelarLlamado: mut("llamados:cancelar"),
  propios: qry<{ _id: Id<"waiterCalls">; motivo: string; texto: string | null; estado: string }[] | null>("llamados:propios"),
  // diner: pagos
  estadoPago: qry<EstadoPago | null>("pagosMesa:estado"),
  cotizar: qry<Record<string, unknown> | null>("pagosMesa:cotizar"),
  dividir: mut<Division>("pagosMesa:dividir"),
  pagar: mut<Inicio>("pagosMesa:pagar"),
  pedirPago: mut<Inicio>("pagosMesa:pedirPago"),
  cancelarMiPedido: mut("pagosMesa:cancelarMiPedido"),
  cancelarMiPagoMp: mut("pagosMesa:cancelarMiPagoMp"),
  confirmarPedido: mut("pagosMesa:confirmarPedido"),
  pago: qry<Record<string, unknown> | null>("pagosMesa:pago"),
  // carta pública
  carta: qry<{ _id: Id<"categories">; nombre: string; productos: Record<string, unknown>[] }[]>("cartaPublica:carta"),
  plato: qry<Record<string, unknown> | null>("cartaPublica:plato"),
  precio: qry<{ total: number; completa: boolean }>("cartaPublica:precio"),
  // take-away
  taEstado: qry<{ abierto: boolean; pausado: boolean; franjas: number[] }>("takeaway:estado"),
  taConfirmar: mut<{ token: string }>("takeaway:confirmar"),
  taSeguimiento: qry<Record<string, unknown> | null>("takeaway:seguimiento"),
  taCancelar: mut("takeaway:cancelarPorCliente"),
  taPagarOnline: mut("takeaway:pagarOnline"),
  taPagarLocal: mut("takeaway:pagarEnElLocal"),
  taConfig: mut("takeaway:guardarConfiguracion"),
  taPausa: mut("takeaway:cambiarPausa"),
  atenderPedido: mut("orders:atenderPedido"),
  // viandas
  vMenus: qry<{ fecha: string; abierto: boolean; platos: { _id: Id<"viandaPlatos">; disponibles: number }[] }[]>("viandas:menus"),
  vPedir: mut<{ token: string }>("viandas:pedir"),
  vCancelar: mut("viandas:cancelar"),
  vMisPedidos: qry<Record<string, unknown>[]>("viandas:misPedidos"),
  vPagarOnline: mut("viandas:pagarOnline"),
  vPagarLocal: mut("viandas:pagarEnElLocal"),
  vAgregarPlato: mut<Id<"viandaPlatos">>("viandasMenu:agregarPlato"),
  vQuitarPlato: mut("viandasMenu:quitarPlato"),
  // customers / recibos / promos
  ensureUser: mut("users:ensureUser"),
  register: mut("customers:register"),
  me: qry<Record<string, unknown> | null>("customers:me"),
  update: mut<Record<string, unknown>>("customers:update"),
  requestDeletion: mut<{ esPersonal: boolean }>("customers:requestDeletion"),
  recibosPorToken: qry<unknown[] | null>("recibos:porToken"),
  misRecibos: qry<unknown[]>("recibos:misRecibos"),
  vigentes: qry<Record<string, unknown>[]>("promosPublicas:vigentes"),
};

// ───────────────────────────── clocks and helpers ─────────────────────────────
/** Thursday 2026-11-19 21:02 in Buenos Aires (UTC-3). */
const NOCHE = ar("2026-11-19T21:02");
/** Thursday 2026-11-19 09:00: viandas are open (cierre 11:00). */
const MANANA_TEMPRANO = ar("2026-11-19T09:00");
const DISPO_A = "dispositivo-a-0001";
const DISPO_B = "dispositivo-b-0002";

/** Full fake timers: scheduled functions (Mercado Pago orders, avisos) never run by themselves. */
function reloj(ms: number) {
  vi.useFakeTimers();
  vi.setSystemTime(ms);
}

beforeEach(() => {
  vi.stubEnv("MP_ACCESS_TOKEN", "TEST-token");
  vi.stubEnv("SITE_URL", "https://bar.test/");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ id: "ORD1", checkout_url: "https://mp.test/checkout/ORD1" })),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** The promise rejects with a ConvexError carrying `code`; returns its data. */
async function codigoDe(p: Promise<unknown>): Promise<{ code: string; message?: string }> {
  const e = (await p.then(
    () => undefined,
    (x: unknown) => x ?? new Error("rejected without a value"),
  )) as { data?: { code: string; message?: string }; message?: string } | undefined;
  expect(e, "expected the call to be rejected").toBeDefined();
  expect(e?.data, `expected a domain error (ConvexError), got: ${String((e as { message?: string })?.message).slice(0, 200)}`).toBeDefined();
  return e!.data!;
}

/** Rejected with a domain error (any of `codes`), and the stored data did not change. */
async function rechazadoSinCambios(f: Fixture, call: () => Promise<unknown>, codes: string[]) {
  const antes = await f.snapshot();
  const antesHolds = await f.t.run((ctx) => ctx.db.query("balanceHolds").collect());
  const data = await codigoDe(call());
  expect(codes, `unexpected code ${data.code}`).toContain(data.code);
  expect(await f.snapshot()).toEqual(antes);
  expect(await f.t.run((ctx) => ctx.db.query("balanceHolds").collect())).toEqual(antesHolds);
  return data;
}

// ───────────────────────────── scenario: a bar with two open tables ─────────────────────────────
async function entrar(f: Fixture, qrId: string, sessionId: Id<"tableSessions">, dispositivo: string) {
  const r = await f.t.mutation(api.solicitar, { qrId, dispositivo });
  if (!r.ok) throw new Error(r.mensaje);
  const acceso = await f.t.run(async (ctx) =>
    (await ctx.db.query("tableAccesses").collect()).find((a) => a.sessionId === sessionId && a.dispositivo === dispositivo && a.estado === "pendiente"),
  );
  await f.as("mozo").mutation(api.aceptar, { accesoId: acceso!._id });
  return { token: r.token, accesoId: acceso!._id };
}

let nClave = 0;
const claveEnvio = () => `qa-envio-${String(++nClave).padStart(8, "0")}-abcdef`;
const clavePago = () => `qa-pago-${String(++nClave).padStart(8, "0")}-abcdef`;

const milanesa = (c: Carta) => ({ productId: c.milanesa, opciones: [c.jugosa], cantidad: 1 });
const agua = (c: Carta) => ({ productId: c.agua, opciones: [], cantidad: 1 });

/** Mesa 3 (3 comensales, diner A joined) and mesa 5 (2 comensales, diner B joined). Milanesa jugosa 8.500 + Agua 1.500 = $ 10.000 on mesa 3. */
async function salon(opts: { comensales?: number; pedido?: boolean } = {}) {
  reloj(NOCHE);
  const f = await setup();
  const c = await cartaDePrueba(f);
  const { ids } = await f.as("dueno").mutation(api.crearMesas, { numeros: [3, 5] });
  const qr = await f.t.run(async (ctx) => Promise.all(ids.map(async (id) => (await ctx.db.get(id))!.qrId)));
  const s3 = (await f.as("mozo").mutation(api.abrir, { mesaId: ids[0], comensales: opts.comensales ?? 3 })).sessionId;
  const s5 = (await f.as("mozo").mutation(api.abrir, { mesaId: ids[1], comensales: 2 })).sessionId;
  const a = await entrar(f, qr[0], s3, DISPO_A);
  const b = await entrar(f, qr[1], s5, DISPO_B);
  const base = { f, c, mesa3: ids[0], mesa5: ids[1], qr3: qr[0], qr5: qr[1], s3, s5, tokenA: a.token, accesoA: a.accesoId, tokenB: b.token };
  if (opts.pedido === false) return { ...base, orden: null as Id<"orders"> | null };
  const orden = (await f.as("mozo").mutation(api.enviar, { mesaId: ids[0], clave: claveEnvio(), items: [milanesa(c), agua(c)] })).id;
  return { ...base, orden };
}
type Salon = Awaited<ReturnType<typeof salon>>;

const credA = (s: Salon) => ({ qrId: s.qr3, token: s.tokenA });
const pagar = (s: Salon, a: Args = {}) => s.f.t.mutation(api.pagar, { ...credA(s), clave: clavePago(), forma: "todo", ...a });
const pedirPago = (s: Salon, a: Args = {}) => s.f.t.mutation(api.pedirPago, { ...credA(s), clave: clavePago(), medio: "efectivo", forma: "todo", ...a });
const cuentaDe = (s: Salon) => s.f.t.query(api.cuenta, credA(s));
const pagosDe = (f: Fixture) => f.t.run((ctx) => ctx.db.query("payments").collect());
const holdsDe = (f: Fixture) => f.t.run((ctx) => ctx.db.query("balanceHolds").collect());
const llamadosDe = (f: Fixture) => f.t.run((ctx) => ctx.db.query("waiterCalls").collect());
const accesosDe = (f: Fixture) => f.t.run((ctx) => ctx.db.query("tableAccesses").collect());
const TOTAL = 1_000_000;

// ═════════════════════════════ 1. CARTA PÚBLICA ═════════════════════════════
describe("carta pública: read without account", () => {
  it("lists active categories with their active products, public fields only, sold-out marked", async () => {
    reloj(NOCHE);
    const f = await setup();
    const c = await cartaDePrueba(f);
    await f.as("dueno").mutation(carta.categories.crear, { nombre: "Vacía" }); // empty category is not listed
    await f.as("dueno").mutation(api_marcarAgotado, { productId: c.flan, hastaNuevoAviso: true });
    const r = await f.t.query(api.carta, {});
    expect(r.map((x) => x.nombre)).toEqual(["Platos"]);
    const flan = r[0].productos.find((p) => p.nombre === "Flan")!;
    expect(flan).toMatchObject({ disponible: false });
    expect(Object.keys(flan).sort()).toEqual(["_id", "descripcion", "disponible", "etiquetas", "fotoUrl", "nombre", "precio", "tieneVariantes"]);
  });

  it("an inactive product disappears from the carta and from its own page", async () => {
    reloj(NOCHE);
    const f = await setup();
    const c = await cartaDePrueba(f);
    await f.as("dueno").mutation(carta.products.setActivo, { productId: c.flan, activo: false });
    const r = await f.t.query(api.carta, {});
    expect(r[0].productos.map((p) => p.nombre)).not.toContain("Flan");
    expect(await f.t.query(api.plato, { productId: c.flan })).toBeNull();
  });

  it("plato: malformed, empty, huge or foreign-table ids read as null (no crash)", async () => {
    reloj(NOCHE);
    const f = await setup();
    const c = await cartaDePrueba(f);
    for (const id of ["", "abc", "../../etc/passwd", "x".repeat(10_000), c.cat as string, "<script>alert(1)</script>"]) {
      expect(await f.t.query(api.plato, { productId: id }), id.slice(0, 20)).toBeNull();
    }
  });

  it("precio: adds the options' extras; an incomplete selection is flagged, never a client price", async () => {
    reloj(NOCHE);
    const f = await setup();
    const c = await cartaDePrueba(f);
    expect(await f.t.query(api.precio, { productId: c.milanesa, opciones: [c.jugosa, c.queso] })).toEqual({ total: 850000 + 50000, completa: true });
    expect(await f.t.query(api.precio, { productId: c.milanesa, opciones: [] })).toEqual({ total: 850000, completa: false });
  });

  it("precio: an option of another product, a repeated option, an inactive option or too many options are rejected", async () => {
    reloj(NOCHE);
    const f = await setup();
    const c = await cartaDePrueba(f);
    const otraOpcion = (await f.as("dueno").mutation(carta.modifiers.crearGrupo, { productId: c.flan, nombre: "Salsa", obligatorio: false, minimo: 0, maximo: 1 })).id;
    const dulce = (await f.as("dueno").mutation(carta.modifiers.crearOpcion, { groupId: otraOpcion, nombre: "Dulce de leche", precioAdicional: 10000 })).id;
    await expectError(f.t.query(api.precio, { productId: c.milanesa, opciones: [dulce] }), "INVALID_INPUT");
    await expectError(f.t.query(api.precio, { productId: c.milanesa, opciones: [c.queso, c.queso] }), "INVALID_INPUT");
    await f.as("dueno").mutation(carta.modifiers.setOpcionActiva, { optionId: c.huevo, activa: false });
    await expectError(f.t.query(api.precio, { productId: c.milanesa, opciones: [c.huevo] }), "INVALID_INPUT");
    // maximo 2 extras: queso + (huevo inactivo) is covered above; add a third active extra and pick three
    const bacon = (await f.as("dueno").mutation(carta.modifiers.crearOpcion, { groupId: c.extras, nombre: "Bacon", precioAdicional: 10000 })).id;
    const palta = (await f.as("dueno").mutation(carta.modifiers.crearOpcion, { groupId: c.extras, nombre: "Palta", precioAdicional: 10000 })).id;
    await expectError(f.t.query(api.precio, { productId: c.milanesa, opciones: [c.queso, bacon, palta] }), "INVALID_INPUT");
  });

  it("precio: a deactivated product is NOT_FOUND", async () => {
    reloj(NOCHE);
    const f = await setup();
    const c = await cartaDePrueba(f);
    await f.as("dueno").mutation(carta.products.setActivo, { productId: c.agua, activo: false });
    await expectError(f.t.query(api.precio, { productId: c.agua, opciones: [] }), "NOT_FOUND");
  });
});
const api_marcarAgotado = mut("disponibilidad:marcarAgotado");

// ═════════════════════════════ 2. QR + ACCESO A LA MESA ═════════════════════════════
describe("QR de la mesa: porQr / solicitar / estadoAcceso", () => {
  it("porQr: a real QR gives the table number and whether it is open; nonsense QRs read as null", async () => {
    const s = await salon({ pedido: false });
    expect(await s.f.t.query(api.porQr, { qrId: s.qr3 })).toEqual({ numero: 3, abierta: true });
    for (const qr of ["", "xyz", s.qr3.toUpperCase(), `${s.qr3}0`, s.qr3.slice(1), "x".repeat(5000), "0".repeat(32), "<img src=x>"]) {
      expect(await s.f.t.query(api.porQr, { qrId: qr }), qr.slice(0, 12)).toBeNull();
    }
  });

  it("solicitar: invalid device ids are INVALID_INPUT and store nothing", async () => {
    const s = await salon({ pedido: false });
    for (const d of ["", "corto", "con espacios en el id 123", "🙂".repeat(20), "x".repeat(65), "<script>alert(1)</script>"]) {
      await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.solicitar, { qrId: s.qr3, dispositivo: d }), "INVALID_INPUT");
    }
  });

  it("solicitar: an unknown or malformed QR is NOT_FOUND and stores nothing", async () => {
    const s = await salon({ pedido: false });
    for (const qr of ["", "nope", "0".repeat(32), s.qr3.toUpperCase()]) {
      await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.solicitar, { qrId: qr, dispositivo: "dispositivo-c-0003" }), "NOT_FOUND");
    }
  });

  it("solicitar: a table without an open session answers sin_sesion (no throw, nothing stored)", async () => {
    const s = await salon({ pedido: false });
    await s.f.as("mozo").mutation(api.cerrar, { sessionId: s.s5, motivo: "cierre" });
    const antes = await s.f.snapshot();
    const r = await s.f.t.mutation(api.solicitar, { qrId: s.qr5, dispositivo: "dispositivo-c-0003" });
    expect(r).toEqual({ ok: false, motivo: "sin_sesion", mensaje: MESAS_MSG.sinSesion });
    expect(await s.f.snapshot()).toEqual(antes);
  });

  it("solicitar: 10 pending devices fill the queue, the 11th gets 'muchos'; the same device re-scanning does not add a row to the count", async () => {
    const s = await salon({ pedido: false });
    for (let i = 0; i < 10; i++) {
      const r = await s.f.t.mutation(api.solicitar, { qrId: s.qr3, dispositivo: `dispositivo-x-${String(i).padStart(4, "0")}` });
      expect(r.ok, `device ${i}`).toBe(true);
    }
    const antes = await s.f.snapshot();
    const r11 = await s.f.t.mutation(api.solicitar, { qrId: s.qr3, dispositivo: "dispositivo-x-0010" });
    expect(r11).toEqual({ ok: false, motivo: "muchos", mensaje: MESAS_MSG.muchos });
    expect(await s.f.snapshot()).toEqual(antes);
    // one of the 10 scans again: still allowed, and its previous pending request is replaced (vencido)
    expect((await s.f.t.mutation(api.solicitar, { qrId: s.qr3, dispositivo: "dispositivo-x-0000" })).ok).toBe(true);
    const pendientes = (await accesosDe(s.f)).filter((a) => a.sessionId === s.s3 && a.estado === "pendiente");
    expect(pendientes).toHaveLength(10);
  });

  it("a pending (not yet accepted) token reads nothing and cannot call the waiter or pay", async () => {
    const s = await salon();
    const r = await s.f.t.mutation(api.solicitar, { qrId: s.qr3, dispositivo: "dispositivo-p-0009" });
    if (!r.ok) throw new Error("solicitar failed");
    expect(await s.f.t.query(api.estadoAcceso, { qrId: s.qr3, token: r.token })).toEqual({ estado: "pendiente" });
    expect(await s.f.t.query(api.cuenta, { qrId: s.qr3, token: r.token })).toBeNull();
    expect(await s.f.t.query(api.sesion, { qrId: s.qr3, token: r.token })).toBeNull();
    expect(await s.f.t.query(api.estadoPago, { qrId: s.qr3, token: r.token })).toBeNull();
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.llamar, { qrId: s.qr3, token: r.token, motivo: "pedir_cuenta" }), "NOT_FOUND");
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.pagar, { qrId: s.qr3, token: r.token, clave: clavePago(), forma: "todo" }), "NOT_FOUND");
  });

  it("a pending request expires after 10 minutes: the diner is told 'vencido' and gets nothing", async () => {
    const s = await salon();
    const r = await s.f.t.mutation(api.solicitar, { qrId: s.qr3, dispositivo: "dispositivo-p-0009" });
    if (!r.ok) throw new Error("solicitar failed");
    vi.setSystemTime(NOCHE + 11 * 60_000);
    expect(await s.f.t.query(api.estadoAcceso, { qrId: s.qr3, token: r.token })).toEqual({ estado: "vencido" });
    const acceso = (await accesosDe(s.f)).find((a) => a.dispositivo === "dispositivo-p-0009")!;
    await expectError(s.f.as("mozo").mutation(api.aceptar, { accesoId: acceso._id }), "INVALID_TRANSITION", MESAS_MSG.noPendiente);
    expect(await s.f.t.query(api.cuenta, { qrId: s.qr3, token: r.token })).toBeNull();
  });

  it("a rejected request reads as 'rechazado' and gives no access", async () => {
    const s = await salon();
    const r = await s.f.t.mutation(api.solicitar, { qrId: s.qr3, dispositivo: "dispositivo-p-0009" });
    if (!r.ok) throw new Error("solicitar failed");
    const acceso = (await accesosDe(s.f)).find((a) => a.dispositivo === "dispositivo-p-0009")!;
    await s.f.as("mozo").mutation(api.rechazar, { accesoId: acceso._id });
    expect(await s.f.t.query(api.estadoAcceso, { qrId: s.qr3, token: r.token })).toEqual({ estado: "rechazado" });
    expect(await s.f.t.query(api.cuenta, { qrId: s.qr3, token: r.token })).toBeNull();
  });

  it("estadoAcceso / cuenta / sesion: malformed tokens read as null (no crash)", async () => {
    const s = await salon();
    for (const token of ["", "abc", s.tokenA.toUpperCase(), `${s.tokenA}0`, s.tokenA.slice(1), "x".repeat(9000), "0".repeat(64)]) {
      expect(await s.f.t.query(api.estadoAcceso, { qrId: s.qr3, token }), token.slice(0, 10)).toBeNull();
      expect(await s.f.t.query(api.cuenta, { qrId: s.qr3, token }), token.slice(0, 10)).toBeNull();
      expect(await s.f.t.query(api.sesion, { qrId: s.qr3, token }), token.slice(0, 10)).toBeNull();
    }
  });

  it("the token of table 3 on the QR of table 5 is rejected everywhere (no cross-table reads or writes)", async () => {
    const s = await salon();
    const cruzado = { qrId: s.qr5, token: s.tokenA };
    expect(await s.f.t.query(api.cuenta, cruzado)).toBeNull();
    expect(await s.f.t.query(api.sesion, cruzado)).toBeNull();
    expect(await s.f.t.query(api.estadoAcceso, cruzado)).toBeNull();
    expect(await s.f.t.query(api.estadoPago, cruzado)).toBeNull();
    expect(await s.f.t.query(api.propios, cruzado)).toBeNull();
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.llamar, { ...cruzado, motivo: "pedir_cuenta" }), "NOT_FOUND");
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.pagar, { ...cruzado, clave: clavePago(), forma: "todo" }), "NOT_FOUND");
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.crearComensal, { ...cruzado, nombre: "Intruso" }), "NOT_FOUND");
  });

  it("a revoked device reads nothing and cannot act", async () => {
    const s = await salon();
    await s.f.as("mozo").mutation(api.revocar, { accesoId: s.accesoA });
    expect(await cuentaDe(s)).toBeNull();
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.llamar, { ...credA(s), motivo: "pedir_cuenta" }), "NOT_FOUND");
  });

  it("a closed session's token is dead: reads null, writes NOT_FOUND, also after the table is reopened", async () => {
    const s = await salon();
    await s.f.as("mozo").mutation(api.cerrar, { sessionId: s.s3, motivo: "se fueron" });
    expect(await cuentaDe(s)).toBeNull();
    expect(await s.f.t.query(api.propios, credA(s))).toBeNull();
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.llamar, { ...credA(s), motivo: "pedir_cuenta" }), "NOT_FOUND");
    await expectRejectedUnchanged(s.f, () => pagar(s), "NOT_FOUND");
    await s.f.as("mozo").mutation(api.abrir, { mesaId: s.mesa3, comensales: 2 });
    expect(await cuentaDe(s)).toBeNull();
    expect(await s.f.t.query(api.estadoAcceso, credA(s))).not.toEqual({ estado: "activo" });
  });

  it("re-scanning the QR from an already-joined device: the old token keeps working until the new request is accepted, then dies", async () => {
    const s = await salon();
    const nuevo = await entrar(s.f, s.qr3, s.s3, DISPO_A);
    expect(await cuentaDe(s)).toBeNull(); // the old token was revoked when the new access was accepted
    expect(await s.f.t.query(api.cuenta, { qrId: s.qr3, token: nuevo.token })).not.toBeNull();
  });

  it("sesion returns only the table facts the diner needs", async () => {
    const s = await salon({ pedido: false });
    const r = (await s.f.t.query(api.sesion, credA(s)))!;
    expect(Object.keys(r).sort()).toEqual(["abiertaEn", "comensales", "numero", "sector"]);
  });
});

// ═════════════════════════════ 3. CUENTA EN VIVO ═════════════════════════════
describe("cuenta en vivo", () => {
  it("shows consumo and saldo; a voided item leaves the total and does not appear as live", async () => {
    const s = await salon();
    let b = (await cuentaDe(s))!;
    expect(b).toMatchObject({ consumo: TOTAL, saldo: TOTAL, pagado: 0, enProceso: 0 });
    const itemAgua = b.items.find((i) => i.anulado !== true && i.nombre === "Agua")!;
    await s.f.as("encargado").mutation(api.anularItem, { itemId: itemAgua.itemId, motivo: "se cayó" });
    b = (await cuentaDe(s))!;
    expect(b.consumo).toBe(850000);
  });

  it("the diner of one table never sees another table's items", async () => {
    const s = await salon();
    const otra = await s.f.as("mozo").mutation(api.enviar, { mesaId: s.mesa5, clave: claveEnvio(), items: [{ productId: s.c.flan, opciones: [], cantidad: 4 }] });
    expect(otra.id).toBeDefined();
    const b = (await cuentaDe(s))!;
    expect(b.consumo).toBe(TOTAL);
    expect(JSON.stringify(b)).not.toContain("Flan");
  });
});

// ═════════════════════════════ 4. PERSONAS (nombres en la mesa) ═════════════════════════════
describe("personas: names on the table", () => {
  it("adds a name (trimmed); empty, whitespace-only and 31+ chars are rejected", async () => {
    const s = await salon({ pedido: false });
    await s.f.t.mutation(api.crearComensal, { ...credA(s), nombre: "  Ana  " });
    const filas = await s.f.t.run((ctx) => ctx.db.query("sessionPersons").collect());
    expect(filas.map((p) => p.nombre)).toEqual(["Ana"]);
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.crearComensal, { ...credA(s), nombre: "" }), "INVALID_INPUT", PERSONAS_MSG.vacio);
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.crearComensal, { ...credA(s), nombre: "   \n\t " }), "INVALID_INPUT", PERSONAS_MSG.vacio);
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.crearComensal, { ...credA(s), nombre: "x".repeat(31) }), "INVALID_INPUT", PERSONAS_MSG.largo);
  });

  it("a double tap on 'agregar' (same name) is a CONFLICT and does not duplicate; case-insensitive", async () => {
    const s = await salon({ pedido: false });
    await s.f.t.mutation(api.crearComensal, { ...credA(s), nombre: "Ana" });
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.crearComensal, { ...credA(s), nombre: "ANA" }), "CONFLICT", PERSONAS_MSG.repetido);
  });

  it("cannot add more names than comensales", async () => {
    const s = await salon({ pedido: false, comensales: 2 });
    await s.f.t.mutation(api.crearComensal, { ...credA(s), nombre: "Ana" });
    await s.f.t.mutation(api.crearComensal, { ...credA(s), nombre: "Beto" });
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.crearComensal, { ...credA(s), nombre: "Carla" }), "CONFLICT", PERSONAS_MSG.topeComensales(2));
  });

  it("HTML in a name is stored as plain text (React escapes it) and a 30-char name is accepted", async () => {
    const s = await salon({ pedido: false });
    await s.f.t.mutation(api.crearComensal, { ...credA(s), nombre: "<b>Ana</b>" });
    await s.f.t.mutation(api.crearComensal, { ...credA(s), nombre: "y".repeat(30) });
    const filas = await s.f.t.run((ctx) => ctx.db.query("sessionPersons").collect());
    expect(filas.map((p) => p.nombre)).toEqual(["<b>Ana</b>", "y".repeat(30)]);
  });

  it("a 20-emoji name (20 characters to the user) is accepted: the limit counts characters, not UTF-16 units", async () => {
    const s = await salon({ pedido: false });
    await s.f.t.mutation(api.crearComensal, { ...credA(s), nombre: "🍕".repeat(20) });
    const filas = await s.f.t.run((ctx) => ctx.db.query("sessionPersons").collect());
    expect(filas).toHaveLength(1);
  });

  it("assign / unassign an item to a person is idempotent and never touches another table's item or person", async () => {
    const s = await salon();
    const { id: ana } = await s.f.t.mutation(api.crearComensal, { ...credA(s), nombre: "Ana" });
    const item = (await cuentaDe(s))!.items[0].itemId;
    expect(await s.f.t.mutation(api.asignarComensal, { ...credA(s), itemId: item, personaId: ana, accion: "sumar" })).toEqual({ personaIds: [ana] });
    expect(await s.f.t.mutation(api.asignarComensal, { ...credA(s), itemId: item, personaId: ana, accion: "sumar" })).toEqual({ personaIds: [ana] });
    expect(await s.f.t.mutation(api.asignarComensal, { ...credA(s), itemId: item, personaId: ana, accion: "quitar" })).toEqual({ personaIds: [] });
    expect(await s.f.t.mutation(api.asignarComensal, { ...credA(s), itemId: item, personaId: ana, accion: "quitar" })).toEqual({ personaIds: [] });
    // foreign item (table 5 order) and foreign person (table 5 session)
    const o5 = await s.f.as("mozo").mutation(api.enviar, { mesaId: s.mesa5, clave: claveEnvio(), items: [{ productId: s.c.flan, opciones: [], cantidad: 1 }] });
    const item5 = (await s.f.t.run((ctx) => ctx.db.query("orderItems").collect())).find((i) => i.orderId === o5.id)!._id;
    const persona5 = (await s.f.t.mutation(api.crearComensal, { qrId: s.qr5, token: s.tokenB, nombre: "Zoe" })).id;
    await rechazadoSinCambios(s.f, () => s.f.t.mutation(api.asignarComensal, { ...credA(s), itemId: item5, personaId: ana, accion: "sumar" }), ["NOT_FOUND"]);
    await rechazadoSinCambios(s.f, () => s.f.t.mutation(api.asignarComensal, { ...credA(s), itemId: item, personaId: persona5, accion: "sumar" }), ["INVALID_INPUT"]);
  });

  it("a voided item can not be assigned", async () => {
    const s = await salon();
    const { id: ana } = await s.f.t.mutation(api.crearComensal, { ...credA(s), nombre: "Ana" });
    const item = (await cuentaDe(s))!.items[0].itemId;
    await s.f.as("encargado").mutation(api.anularItem, { itemId: item, motivo: "error" });
    await rechazadoSinCambios(s.f, () => s.f.t.mutation(api.asignarComensal, { ...credA(s), itemId: item, personaId: ana, accion: "sumar" }), ["CONFLICT", "NOT_FOUND"]);
  });
});

// ═════════════════════════════ 5. LLAMAR AL MOZO ═════════════════════════════
describe("llamar al mozo", () => {
  const llamar = (s: Salon, motivo: string, extra: Args = {}) => s.f.t.mutation(api.llamar, { ...credA(s), motivo, ...extra });

  it("creates a call; calling 50 times the same motivo returns the existing one and creates ONE row", async () => {
    const s = await salon({ pedido: false });
    const primero = await llamar(s, "pedir_cuenta");
    expect(primero).toMatchObject({ ok: true, existente: false });
    for (let i = 0; i < 49; i++) {
      const r = await llamar(s, "pedir_cuenta");
      expect(r).toMatchObject({ ok: true, existente: true, id: (primero as { id: Id<"waiterCalls"> }).id });
    }
    expect(await llamadosDe(s.f)).toHaveLength(1);
  });

  it("spamming different motivos is rate limited (30 s): one row, then allowed again after 30 s", async () => {
    const s = await salon({ pedido: false });
    await llamar(s, "pedir_cuenta");
    for (const m of ["quiero_pedir", "necesito_algo"]) {
      const r = await llamar(s, m);
      expect(r).toMatchObject({ ok: false, motivo: "muy_seguido", mensaje: LLAMADOS_MSG.muySeguido });
    }
    expect(await llamadosDe(s.f)).toHaveLength(1);
    vi.setSystemTime(NOCHE + 31_000);
    expect(await llamar(s, "quiero_pedir")).toMatchObject({ ok: true, existente: false });
    expect(await llamadosDe(s.f)).toHaveLength(2);
  });

  it("'otro' needs a text (trimmed, 1-80 chars); other motivos carry no text; unknown motivo is a validator error", async () => {
    const s = await salon({ pedido: false });
    for (const texto of [undefined, "", "   ", "\n\t", "z".repeat(81)]) {
      await expectRejectedUnchanged(s.f, () => llamar(s, "otro", texto === undefined ? {} : { texto }), "INVALID_INPUT", LLAMADOS_MSG.texto);
    }
    await expectRejectedUnchanged(s.f, () => llamar(s, "pedir_cuenta", { texto: "hola" }), "INVALID_INPUT", LLAMADOS_MSG.texto);
    await expect(llamar(s, "pedir_la_luna")).rejects.toThrow();
    expect(await llamadosDe(s.f)).toHaveLength(0);
    expect(await llamar(s, "otro", { texto: "  <b>una silla</b>  " })).toMatchObject({ ok: true });
    expect((await llamadosDe(s.f))[0].texto).toBe("<b>una silla</b>");
  });

  it("an 'otro' text of 60 emoji (60 characters to the user, limit 80) is accepted", async () => {
    const s = await salon({ pedido: false });
    const r = await llamar(s, "otro", { texto: "🙏".repeat(60) });
    expect(r).toMatchObject({ ok: true });
  });

  it("cancel: only while active; twice is INVALID_TRANSITION; a call of another table is NOT_FOUND", async () => {
    const s = await salon({ pedido: false });
    const r = (await llamar(s, "pedir_cuenta")) as { id: Id<"waiterCalls"> };
    const otro = (await s.f.t.mutation(api.llamar, { qrId: s.qr5, token: s.tokenB, motivo: "necesito_algo" })) as { id: Id<"waiterCalls"> };
    await rechazadoSinCambios(s.f, () => s.f.t.mutation(api.cancelarLlamado, { ...credA(s), llamadoId: otro.id }), ["NOT_FOUND"]);
    await s.f.t.mutation(api.cancelarLlamado, { ...credA(s), llamadoId: r.id });
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.cancelarLlamado, { ...credA(s), llamadoId: r.id }), "INVALID_TRANSITION", LLAMADOS_MSG.noActivo);
  });

  it("after the waiter's 'Voy' the call can no longer be cancelled and the diner sees it as atendido", async () => {
    const s = await salon({ pedido: false });
    const r = (await llamar(s, "pedir_cuenta")) as { id: Id<"waiterCalls"> };
    await s.f.as("mozo").mutation(api.voyMesa, { sessionId: s.s3 });
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.cancelarLlamado, { ...credA(s), llamadoId: r.id }), "INVALID_TRANSITION", LLAMADOS_MSG.noActivo);
    expect((await s.f.t.query(api.propios, credA(s)))![0]).toMatchObject({ estado: "atendido" });
  });

  it("closing the table cancels its active calls and the diner can not call any more", async () => {
    const s = await salon({ pedido: false });
    await llamar(s, "pedir_cuenta");
    await s.f.as("mozo").mutation(api.cerrar, { sessionId: s.s3, motivo: "fin" });
    expect((await llamadosDe(s.f))[0].estado).toBe("cancelado");
    await expectRejectedUnchanged(s.f, () => llamar(s, "pedir_cuenta"), "NOT_FOUND");
  });

  it("propios lists only this table's calls", async () => {
    const s = await salon({ pedido: false });
    await llamar(s, "pedir_cuenta");
    await s.f.t.mutation(api.llamar, { qrId: s.qr5, token: s.tokenB, motivo: "necesito_algo" });
    expect((await s.f.t.query(api.propios, credA(s)))!.map((c) => c.motivo)).toEqual(["pedir_cuenta"]);
  });
});

// ═════════════════════════════ 6. PAGO EN LA MESA ═════════════════════════════
describe("pago en la mesa: estado / cotizar / dividir", () => {
  it("estado shows the saldo; cotizar computes the amount on the server for todo, monto and partes", async () => {
    const s = await salon();
    expect(await s.f.t.query(api.estadoPago, credA(s))).toMatchObject({ saldo: TOTAL, disponible: TOTAL, pagada: false, division: null });
    expect(await s.f.t.query(api.cotizar, { ...credA(s), forma: "todo", propina: 100000 })).toMatchObject({ monto: TOTAL, propina: 100000, total: 1_100_000 });
    expect(await s.f.t.query(api.cotizar, { ...credA(s), forma: "monto", monto: 250000 })).toMatchObject({ monto: 250000 });
  });

  it("dividir: 2..comensales are valid; 0, 1, 31, 2.5, NaN, more than comensales are rejected and the split does not change", async () => {
    const s = await salon(); // 3 comensales
    for (const partes of [0, 1, -3, 31, 2.5, Number.NaN]) {
      await rechazadoSinCambios(s.f, () => s.f.t.mutation(api.dividir, { ...credA(s), partes }), ["INVALID_INPUT"]);
    }
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.dividir, { ...credA(s), partes: 4 }), "INVALID_INPUT", PAGOS_MESA_MSG.partesComensales(3));
    expect(await s.f.t.mutation(api.dividir, { ...credA(s), partes: 3 })).toMatchObject({ partes: 3, pagadas: 0 });
  });

  it("dividir: a table with a single comensal cannot be split", async () => {
    const s = await salon({ comensales: 1 });
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.dividir, { ...credA(s), partes: 2 }), "INVALID_INPUT", PAGOS_MESA_MSG.sinDividir);
  });

  it("cotizar / estado of a table with nothing ordered: no saldo to pay", async () => {
    const s = await salon({ pedido: false });
    expect(await s.f.t.query(api.estadoPago, credA(s))).toMatchObject({ saldo: 0, disponible: 0, pagada: false });
    await rechazadoSinCambios(s.f, () => s.f.t.query(api.cotizar, { ...credA(s), forma: "todo" }) as Promise<unknown>, ["CONFLICT"]);
  });
});

describe("pago en la mesa: pagar con Mercado Pago (anti-tontos)", () => {
  it("todo: reserves the whole saldo once; the tip is kept apart", async () => {
    const s = await salon();
    const r = await pagar(s, { propina: 50000 });
    expect(r).toMatchObject({ ok: true, monto: TOTAL, propina: 50000, total: TOTAL + 50000 });
    expect(await pagosDe(s.f)).toHaveLength(1);
    expect(await s.f.t.query(api.estadoPago, credA(s))).toMatchObject({ saldo: 0, disponible: 0, reservado: TOTAL });
  });

  it("paying 0, negative, decimal, NaN or Infinity is rejected; nothing is reserved", async () => {
    const s = await salon();
    for (const monto of [0, -100, 0.5, 100.7, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      await rechazadoSinCambios(s.f, () => pagar(s, { forma: "monto", monto }), ["INVALID_INPUT"]);
    }
    await expectRejectedUnchanged(s.f, () => pagar(s, { forma: "monto" }), "INVALID_INPUT", PAGOS_MESA_MSG.monto);
  });

  it("paying more than the saldo is rejected with the saldo in the message", async () => {
    const s = await salon();
    await expectRejectedUnchanged(s.f, () => pagar(s, { forma: "monto", monto: TOTAL + 1 }), "INVALID_INPUT", PAGOS_MESA_MSG.superaSaldo(TOTAL));
    await expectRejectedUnchanged(s.f, () => pagar(s, { forma: "monto", monto: 99_999_999_999 }), "INVALID_INPUT", PAGOS_MESA_MSG.superaSaldo(TOTAL));
  });

  it("tip: negative, decimal, NaN or above 100% of the amount is rejected", async () => {
    const s = await salon();
    await expectRejectedUnchanged(s.f, () => pagar(s, { propina: -1 }), "INVALID_INPUT", PAGOS_MESA_MSG.propinaNegativa);
    await expectRejectedUnchanged(s.f, () => pagar(s, { propina: 10.5 }), "INVALID_INPUT", PAGOS_MESA_MSG.propinaInvalida);
    await expectRejectedUnchanged(s.f, () => pagar(s, { propina: Number.NaN }), "INVALID_INPUT", PAGOS_MESA_MSG.propinaInvalida);
    await expectRejectedUnchanged(s.f, () => pagar(s, { propina: TOTAL + 1 }), "INVALID_INPUT", PAGOS_MESA_MSG.propinaMax);
  });

  it("the payment key must look like a key; an empty or giant one is rejected", async () => {
    const s = await salon();
    for (const clave of ["", "corta", "con espacios y símbolos!!", "k".repeat(65)]) {
      await expectRejectedUnchanged(s.f, () => pagar(s, { clave }), "INVALID_INPUT", PAGOS_MESA_ONLINE_MSG.clave);
    }
  });

  it("double / triple tap with the same key returns the same payment: one payment, one hold", async () => {
    const s = await salon();
    const clave = clavePago();
    const r1 = (await pagar(s, { clave })) as { pagoId: Id<"payments"> };
    const r2 = (await pagar(s, { clave })) as { pagoId: Id<"payments"> };
    const r3 = (await pagar(s, { clave })) as { pagoId: Id<"payments"> };
    expect(r2.pagoId).toBe(r1.pagoId);
    expect(r3.pagoId).toBe(r1.pagoId);
    expect(await pagosDe(s.f)).toHaveLength(1);
    expect(await holdsDe(s.f)).toHaveLength(1);
  });

  it("the same device tapping again with ANOTHER key and amount gets the open payment back, never a second charge", async () => {
    const s = await salon();
    const r1 = (await pagar(s, { forma: "monto", monto: 400000 })) as { pagoId: Id<"payments"> };
    const r2 = (await pagar(s, { forma: "monto", monto: 100000 })) as { pagoId: Id<"payments"> };
    expect(r2.pagoId).toBe(r1.pagoId);
    expect(await pagosDe(s.f)).toHaveLength(1);
  });

  it("two diners paying 'todo' at the same time: the second is told there is no saldo; never charged more than the bill", async () => {
    const s = await salon();
    const b = await entrar(s.f, s.qr3, s.s3, DISPO_B);
    await pagar(s);
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.pagar, { qrId: s.qr3, token: b.token, clave: clavePago(), forma: "todo" }), "CONFLICT", PAGOS_MESA_MSG.sinSaldo);
    expect(await pagosDe(s.f)).toHaveLength(1);
  });

  it("a second diner paying 'todo' after a partial payment gets only the remaining saldo", async () => {
    const s = await salon();
    const b = await entrar(s.f, s.qr3, s.s3, DISPO_B);
    await pagar(s, { forma: "monto", monto: 400000 });
    const r = await s.f.t.mutation(api.pagar, { qrId: s.qr3, token: b.token, clave: clavePago(), forma: "todo" });
    expect(r).toMatchObject({ ok: true, monto: 600000 });
    expect((await holdsDe(s.f)).reduce((a, h) => a + h.monto, 0)).toBe(TOTAL);
  });

  it("montoConfirmado that no longer matches returns saldo_cambio and reserves nothing", async () => {
    const s = await salon();
    const antes = await holdsDe(s.f);
    const r = await pagar(s, { montoConfirmado: TOTAL - 1 });
    expect(r).toMatchObject({ ok: false, motivo: "saldo_cambio", monto: TOTAL });
    expect(await holdsDe(s.f)).toEqual(antes);
    expect(await pagosDe(s.f)).toHaveLength(0);
  });

  it("a table with nothing to pay: CONFLICT sin saldo, nothing stored", async () => {
    const s = await salon({ pedido: false });
    await expectRejectedUnchanged(s.f, () => pagar(s), "CONFLICT", PAGOS_MESA_MSG.sinSaldo);
  });

  it("paying by partes needs a split first; with the split the first part is 1/3 rounded up", async () => {
    const s = await salon();
    await expectRejectedUnchanged(s.f, () => pagar(s, { forma: "partes" }), "INVALID_INPUT", PAGOS_MESA_MSG.sinDivision);
    await s.f.t.mutation(api.dividir, { ...credA(s), partes: 3 });
    expect(await pagar(s, { forma: "partes" })).toMatchObject({ ok: true, monto: 333334 });
  });

  it("once a part is in progress the split can not be changed", async () => {
    const s = await salon();
    await s.f.t.mutation(api.dividir, { ...credA(s), partes: 3 });
    await pagar(s, { forma: "partes" });
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.dividir, { ...credA(s), partes: 2 }), "CONFLICT", PAGOS_MESA_MSG.divisionFija);
  });

  it("a payment by items with nonsense fractions (0/0, 1/0, 5/2, negative, NaN) or unknown items is rejected, not NaN", async () => {
    const s = await salon();
    const item = (await cuentaDe(s))!.items[0].itemId;
    const o5 = await s.f.as("mozo").mutation(api.enviar, { mesaId: s.mesa5, clave: claveEnvio(), items: [{ productId: s.c.flan, opciones: [], cantidad: 1 }] });
    const item5 = (await s.f.t.run((ctx) => ctx.db.query("orderItems").collect())).find((i) => i.orderId === o5.id)!._id;
    const casos: { itemId: Id<"orderItems">; numerador: number; denominador: number }[] = [
      { itemId: item, numerador: 0, denominador: 0 },
      { itemId: item, numerador: 1, denominador: 0 },
      { itemId: item, numerador: 5, denominador: 2 },
      { itemId: item, numerador: -1, denominador: 2 },
      { itemId: item, numerador: Number.NaN, denominador: 2 },
      { itemId: item, numerador: 1, denominador: Number.POSITIVE_INFINITY },
      { itemId: item5, numerador: 1, denominador: 1 }, // another table's item
    ];
    for (const c of casos) {
      await rechazadoSinCambios(s.f, () => pagar(s, { forma: "items", seleccion: [c] }), ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"]);
    }
    await rechazadoSinCambios(s.f, () => pagar(s, { forma: "items", seleccion: [] }), ["INVALID_INPUT", "CONFLICT"]);
    await rechazadoSinCambios(s.f, () => pagar(s, { forma: "items" }), ["INVALID_INPUT", "CONFLICT"]);
  });

  it("paying 'persona' for a person of another table is rejected", async () => {
    const s = await salon();
    const zoe = (await s.f.t.mutation(api.crearComensal, { qrId: s.qr5, token: s.tokenB, nombre: "Zoe" })).id;
    await rechazadoSinCambios(s.f, () => pagar(s, { forma: "persona", personaId: zoe }), ["INVALID_INPUT", "NOT_FOUND"]);
    await rechazadoSinCambios(s.f, () => pagar(s, { forma: "persona" }), ["INVALID_INPUT", "CONFLICT"]);
  });

  it("a person's items that were already paid can not be paid twice", async () => {
    const s = await salon();
    const ana = (await s.f.t.mutation(api.crearComensal, { ...credA(s), nombre: "Ana" })).id;
    for (const i of (await cuentaDe(s))!.items) await s.f.t.mutation(api.asignarComensal, { ...credA(s), itemId: i.itemId, personaId: ana, accion: "sumar" });
    await pagar(s, { forma: "persona", personaId: ana });
    const b = await entrar(s.f, s.qr3, s.s3, DISPO_B);
    const e = await rechazadoSinCambios(s.f, () => s.f.t.mutation(api.pagar, { qrId: s.qr3, token: b.token, clave: clavePago(), forma: "persona", personaId: ana }), ["CONFLICT"]);
    expect(e.message).toBe("Esa persona no tiene nada pendiente de pago.");
    expect(await pagosDe(s.f)).toHaveLength(1);
  });

  it("paying after the table was closed is NOT_FOUND and creates nothing", async () => {
    const s = await salon();
    await s.f.as("mozo").mutation(api.cerrar, { sessionId: s.s3, motivo: "se fueron sin pagar" });
    await expectRejectedUnchanged(s.f, () => pagar(s), "NOT_FOUND");
  });

  it("the waiter can not close the table while the diner's payment is in progress", async () => {
    const s = await salon();
    await pagar(s);
    await expectRejectedUnchanged(s.f, () => s.f.as("mozo").mutation(api.cerrar, { sessionId: s.s3, motivo: "x" }), "CONFLICT", PAGOS_MESA_MSG.cierre);
  });

  it("an extra field in the payload (client-side price, 'total', 'estado') is rejected by the validator", async () => {
    const s = await salon();
    await expect(pagar(s, { precio: 1 })).rejects.toThrow(/(extra field|Unexpected field)/);
    await expect(pagar(s, { total: 1, estado: "approved" })).rejects.toThrow(/(extra field|Unexpected field)/);
    expect(await pagosDe(s.f)).toHaveLength(0);
  });

  it("when Mercado Pago is not configured the table diner is told to pay with the waiter, not the take-away copy", async () => {
    const s = await salon();
    vi.stubEnv("MP_ACCESS_TOKEN", "");
    const e = await codigoDe(pagar(s));
    expect(e.code).toBe("CONFLICT");
    expect(e.message).toBeDefined();
    expect(e.message).not.toMatch(/retirar/i);
    expect(e.message).not.toBe(MENSAJES_PAGO_ONLINE.noDisponible);
    expect(e.message).toBe(PAGOS_MESA_ONLINE_MSG.sinMercadoPago);
  });

  it("pago: the diner reads its own payment; another table's payment id reads null", async () => {
    const s = await salon();
    const r = (await pagar(s)) as { pagoId: Id<"payments"> };
    expect(await s.f.t.query(api.pago, { ...credA(s), pagoId: r.pagoId })).toMatchObject({ estado: "created", monto: TOTAL });
    expect(await s.f.t.query(api.pago, { qrId: s.qr5, token: s.tokenB, pagoId: r.pagoId })).toBeNull();
  });

  it("cancelarMiPagoMp: another table's diner gets NOT_FOUND, another diner of the same table FORBIDDEN; the owner can cancel (twice is idempotent)", async () => {
    const s = await salon();
    const r = (await pagar(s)) as { pagoId: Id<"payments"> };
    await rechazadoSinCambios(s.f, () => s.f.t.mutation(api.cancelarMiPagoMp, { qrId: s.qr5, token: s.tokenB, pagoId: r.pagoId }), ["NOT_FOUND"]);
    const b = await entrar(s.f, s.qr3, s.s3, DISPO_B);
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.cancelarMiPagoMp, { qrId: s.qr3, token: b.token, pagoId: r.pagoId }), "FORBIDDEN", PAGOS_MESA_ONLINE_MSG.ajeno);
    await s.f.t.mutation(api.cancelarMiPagoMp, { ...credA(s), pagoId: r.pagoId });
    expect(await s.f.t.mutation(api.cancelarMiPagoMp, { ...credA(s), pagoId: r.pagoId })).toMatchObject({ yaCancelado: true });
    expect(await s.f.t.query(api.estadoPago, credA(s))).toMatchObject({ disponible: TOTAL, reservado: 0 });
  });
});

describe("pago en la mesa: pedir pagar con efectivo / tarjeta", () => {
  it("creates a pending request and calls the waiter; double tap with the same key is the same request", async () => {
    const s = await salon();
    const clave = clavePago();
    const r1 = (await pedirPago(s, { clave })) as { pagoId: Id<"payments"> };
    const r2 = (await pedirPago(s, { clave })) as { pagoId: Id<"payments"> };
    expect(r2.pagoId).toBe(r1.pagoId);
    expect(await pagosDe(s.f)).toHaveLength(1);
    expect((await llamadosDe(s.f)).filter((c) => c.pagoId !== undefined)).toHaveLength(1);
  });

  it("a second request with another key is CONFLICT (one open request per diner) and mixing with Mercado Pago is blocked", async () => {
    const s = await salon();
    await pedirPago(s);
    await expectRejectedUnchanged(s.f, () => pedirPago(s, { medio: "tarjeta" }), "CONFLICT", PEDIDO_PAGO_MSG.yaTiene);
    await expectRejectedUnchanged(s.f, () => pagar(s), "CONFLICT", PAGOS_MESA_ONLINE_MSG.tienePedido);
  });

  it("an unknown medio is a validator error; amount rules are the same as Mercado Pago", async () => {
    const s = await salon();
    await expect(pedirPago(s, { medio: "bitcoin" })).rejects.toThrow();
    await expectRejectedUnchanged(s.f, () => pedirPago(s, { forma: "monto", monto: 0 }), "INVALID_INPUT", PAGOS_MESA_MSG.monto);
    await expectRejectedUnchanged(s.f, () => pedirPago(s, { forma: "monto", monto: TOTAL + 1 }), "INVALID_INPUT", PAGOS_MESA_MSG.superaSaldo(TOTAL));
  });

  it("cancelarMiPedido: the owner cancels (twice is idempotent) and the saldo is free again; another diner is FORBIDDEN; another table NOT_FOUND", async () => {
    const s = await salon();
    const r = (await pedirPago(s)) as { pagoId: Id<"payments"> };
    const b = await entrar(s.f, s.qr3, s.s3, DISPO_B);
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.cancelarMiPedido, { qrId: s.qr3, token: b.token, pagoId: r.pagoId }), "FORBIDDEN", PEDIDO_PAGO_MSG.ajeno);
    await rechazadoSinCambios(s.f, () => s.f.t.mutation(api.cancelarMiPedido, { qrId: s.qr5, token: s.tokenB, pagoId: r.pagoId }), ["NOT_FOUND"]);
    await s.f.t.mutation(api.cancelarMiPedido, { ...credA(s), pagoId: r.pagoId });
    await s.f.t.mutation(api.cancelarMiPedido, { ...credA(s), pagoId: r.pagoId });
    expect(await s.f.t.query(api.estadoPago, credA(s))).toMatchObject({ disponible: TOTAL, reservado: 0 });
  });

  it("once the waiter confirms ('Cobrado') the diner can not cancel it and the table reads as paid", async () => {
    const s = await salon();
    const r = (await pedirPago(s)) as { pagoId: Id<"payments"> };
    await s.f.as("mozo").mutation(api.confirmarPedido, { pagoId: r.pagoId });
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.cancelarMiPedido, { ...credA(s), pagoId: r.pagoId }), "CONFLICT", PEDIDO_PAGO_MSG.cobrado);
    expect(await s.f.t.query(api.estadoPago, credA(s))).toMatchObject({ saldo: 0, pagada: true });
  });
});

// ═════════════════════════════ 7. RESERVAS ═════════════════════════════
describe("reservas", () => {
  async function listo(ahora = AHORA_RESERVAS) {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(ahora);
    const f = await setup();
    await configurar(f, CONFIG_RESERVAS);
    return f;
  }
  const reservar = (f: Fixture, over: Args = {}) => f.t.mutation(reservas.crear, { ...RESERVA, ...over });
  const tel = (n: number) => `11 4444-${1000 + n}`;

  it("disponibilidad: bad dates and party sizes are INVALID_INPUT; past and out-of-window nights read closed", async () => {
    const f = await listo();
    for (const fecha of ["", "hoy", "2026-13-01", "2026-02-30", "19/11/2026", "2026-11-19T20:00", "💥"]) {
      await expectError(f.t.query(reservas.disponibilidad, { fecha, personas: 2 }), "INVALID_INPUT", MENSAJES_RESERVA.fecha);
    }
    for (const personas of [0, -1, 41, 2.5, 500, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expectError(f.t.query(reservas.disponibilidad, { fecha: "2026-11-20", personas }), "INVALID_INPUT", MENSAJES_RESERVA.personas);
    }
    expect(await f.t.query(reservas.disponibilidad, { fecha: "2026-11-18", personas: 2 })).toMatchObject({ abierta: false, entra: false });
    expect(await f.t.query(reservas.disponibilidad, { fecha: "2026-12-30", personas: 2 })).toMatchObject({ abierta: false, entra: false });
    expect(await f.t.query(reservas.disponibilidad, { fecha: "2026-12-19", personas: 2 })).toMatchObject({ abierta: true, entra: true });
  });

  it("books a table: confirmed, only the token comes back, data normalized", async () => {
    const f = await listo();
    const r = await reservar(f, { nombre: "  Ana    Pérez ", observaciones: "  cumple  " });
    expect(Object.keys(r)).toEqual(["token"]);
    expect((await todas(f))[0]).toMatchObject({ nombre: "Ana Pérez", observaciones: "cumple", estado: "confirmada", personas: 4 });
  });

  it("party sizes 0, -1, 2.5, 41, 500, NaN, Infinity are rejected and store nothing", async () => {
    const f = await listo();
    for (const personas of [0, -1, 2.5, 41, 500, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expectRejectedUnchanged(f, () => reservar(f, { personas }), "INVALID_INPUT", MENSAJES_RESERVA.personas);
    }
  });

  it("past dates, past hour today and dates beyond the window are rejected", async () => {
    const f = await listo(ar("2026-11-19T21:30"));
    await expectRejectedUnchanged(f, () => reservar(f, { fecha: "2026-11-18" }), "INVALID_INPUT", MENSAJES_RESERVA.fueraDeVentana(30));
    await expectRejectedUnchanged(f, () => reservar(f, { fecha: "2026-12-20" }), "INVALID_INPUT", MENSAJES_RESERVA.fueraDeVentana(30));
    await expectRejectedUnchanged(f, () => reservar(f, { fecha: "2026-11-19", hora: "20:00" }), "INVALID_INPUT", MENSAJES_RESERVA.yaPaso);
    await expect(reservar(f, { fecha: "2026-12-19", hora: "20:00" })).resolves.toHaveProperty("token");
  });

  it("hours outside the nightly window or malformed are rejected; both ends of the window are valid", async () => {
    const f = await listo();
    for (const hora of ["19:59", "22:01", "03:00", "23:59"]) {
      await expectRejectedUnchanged(f, () => reservar(f, { hora }), "INVALID_INPUT", MENSAJES_RESERVA.fueraDeHorario("20:00", "22:00"));
    }
    for (const hora of ["", "25:00", "20:5", "8pm", "20:60", "20:00:00", "💥"]) {
      await expectRejectedUnchanged(f, () => reservar(f, { hora }), "INVALID_INPUT", MENSAJES_RESERVA.hora);
    }
    await reservar(f, { hora: "20:00", telefono: tel(1) });
    await reservar(f, { hora: "22:00", telefono: tel(2) });
    expect(await todas(f)).toHaveLength(2);
  });

  it("names: empty, blank, 1 char and 61 chars are rejected; HTML is stored as plain text", async () => {
    const f = await listo();
    for (const nombre of ["", "    ", "A", "x".repeat(61)]) {
      await expectRejectedUnchanged(f, () => reservar(f, { nombre }), "INVALID_INPUT", MENSAJES_RESERVA.nombre);
    }
    await reservar(f, { nombre: "<script>alert(1)</script>" });
    expect((await todas(f))[0].nombre).toBe("<script>alert(1)</script>");
  });

  it("phones: letters, too short, foreign or 0800 numbers are rejected", async () => {
    const f = await listo();
    for (const telefono of ["", "abc", "123", "+1 415 555 1234", "0800 123 4567", "11 5555-1234 ext 2", "💥"]) {
      await expectRejectedUnchanged(f, () => reservar(f, { telefono }), "INVALID_INPUT", MENSAJES_RESERVA.telefono);
    }
  });

  it("observaciones: 301 chars rejected; 300 emoji accepted; whitespace-only is stored as none", async () => {
    const f = await listo();
    await expectRejectedUnchanged(f, () => reservar(f, { observaciones: "x".repeat(301) }), "INVALID_INPUT", "Las observaciones admiten hasta 300 caracteres.");
    await reservar(f, { observaciones: "😀".repeat(300), telefono: tel(1) });
    await reservar(f, { observaciones: "   \n  ", telefono: tel(2) });
    const filas = await todas(f);
    expect(filas.find((r) => r.telefono === "+541144441001")?.observaciones).toBe("😀".repeat(300));
    expect(filas.find((r) => r.telefono === "+541144441002")?.observaciones).toBeUndefined();
  });

  it("three active reservations on the same phone (any spelling) are refused; cancelling one frees the slot", async () => {
    const f = await listo();
    const a = await reservar(f, { telefono: "11 5555-1234", fecha: "2026-11-20" });
    await reservar(f, { telefono: "+54 9 11 5555-1234", fecha: "2026-11-21" });
    await expectRejectedUnchanged(f, () => reservar(f, { telefono: "011 15 5555 1234", fecha: "2026-11-22" }), "CONFLICT", MENSAJES_RESERVA.limite(2));
    await f.t.mutation(reservas.cancelar, { token: a.token });
    await reservar(f, { telefono: "11 5555-1234", fecha: "2026-11-22" });
    expect((await todas(f)).filter((r) => r.estado === "confirmada")).toHaveLength(2);
  });

  it("a double tap on 'Reservar' (same phone, date, hour and party) books the table once and says why", async () => {
    const f = await listo();
    await Promise.allSettled([reservar(f), reservar(f)]);
    expect((await todas(f)).filter((r) => r.estado === "confirmada")).toHaveLength(1);
    await expectRejectedUnchanged(f, () => reservar(f), "CONFLICT", MENSAJES_RESERVA.duplicada);
    // another hour or party of the same phone is a different booking, and a cancelled one frees the slot
    await reservar(f, { hora: "21:00" });
    await reservar(f, { telefono: tel(7) });
    expect((await todas(f)).filter((r) => r.estado === "confirmada")).toHaveLength(3);
  });

  it("a full night refuses another party and lists up to 3 nearby nights with room (no table counts)", async () => {
    const f = await listo();
    for (let i = 0; i < 15; i++) {
      await f.as("encargado").mutation(panel.crear, { ...RESERVA, personas: 2, nombre: `Cupo ${i}`, telefono: tel(i), hora: "20:00" });
    }
    const e = (await codigoConAlternativas(reservar(f, { personas: 2, telefono: tel(99) })))!;
    expect(e).toMatchObject({ code: "CONFLICT", message: MENSAJES_RESERVA.sinCupo });
    expect(e.alternativas!.length).toBeGreaterThan(0);
    expect(e.alternativas!.length).toBeLessThanOrEqual(3);
    expect(await f.t.query(reservas.disponibilidad, { fecha: "2026-11-19", personas: 2 })).toMatchObject({ entra: false });
  });

  it("porToken shows only that reservation (no phone, no token); nonsense tokens read null", async () => {
    const f = await listo();
    const { token } = await reservar(f);
    const r = (await f.t.query(reservas.porToken, { token }))!;
    expect(Object.keys(r).sort()).toEqual(["cancelable", "estado", "fecha", "hora", "inicioEn", "nombre", "observaciones", "personas"]);
    for (const t of ["", "abc", token.toUpperCase(), `${token}0`, "0".repeat(32), "x".repeat(10_000)]) {
      expect(await f.t.query(reservas.porToken, { token: t }), t.slice(0, 8)).toBeNull();
    }
  });

  it("cancel: twice is INVALID_TRANSITION, nonsense tokens NOT_FOUND, after the start time CONFLICT; the night's room comes back", async () => {
    const f = await listo();
    const { token } = await reservar(f, { personas: 10, fecha: "2026-11-20" });
    expect(await f.t.query(reservas.disponibilidad, { fecha: "2026-11-20", personas: 2 })).toMatchObject({ entra: true });
    await f.t.mutation(reservas.cancelar, { token });
    await expectRejectedUnchanged(f, () => f.t.mutation(reservas.cancelar, { token }), "INVALID_TRANSITION", MENSAJES_RESERVA.noCancelable);
    for (const t of ["", "abc", "0".repeat(32)]) await expectRejectedUnchanged(f, () => f.t.mutation(reservas.cancelar, { token: t }), "NOT_FOUND");
    const hoy = await reservar(f, { telefono: tel(5) });
    vi.setSystemTime(ar("2026-11-19T20:30"));
    await expectRejectedUnchanged(f, () => f.t.mutation(reservas.cancelar, { token: hoy.token }), "CONFLICT", MENSAJES_RESERVA.yaEmpezoCancelar);
    expect((await f.t.query(reservas.porToken, { token: hoy.token }))).toMatchObject({ cancelable: false });
  });

  it("a reservation the party already arrived to (finalizada) can not be cancelled by the diner", async () => {
    const f = await listo();
    const { token } = await reservar(f);
    const id = (await todas(f))[0]._id;
    await f.as("encargado").mutation(panel.marcarLlegada, { reservationId: id });
    await expectRejectedUnchanged(f, () => f.t.mutation(reservas.cancelar, { token }), "INVALID_TRANSITION", MENSAJES_RESERVA.noCancelable);
  });

  it("avisos push: unknown token NOT_FOUND; a cancelled reservation takes no subscription; desuscribir twice is harmless", async () => {
    const f = await listo();
    const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", p256dh: "BPk_abc-123", auth: "au_th-1" };
    await expectRejectedUnchanged(f, () => f.t.mutation(avisosReserva.suscribir, { token: "0".repeat(32), ...sub }), "NOT_FOUND");
    const { token } = await reservar(f);
    await f.t.mutation(avisosReserva.suscribir, { token, ...sub });
    expect(await f.t.query(avisosReserva.estado, { token })).toMatchObject({ activo: true });
    expect(await f.t.mutation(avisosReserva.desuscribir, { token })).toBe(true);
    expect(await f.t.mutation(avisosReserva.desuscribir, { token })).toBe(false);
    await f.t.mutation(reservas.cancelar, { token });
    await expectRejectedUnchanged(f, () => f.t.mutation(avisosReserva.suscribir, { token, ...sub }), "INVALID_TRANSITION", "Esta reserva ya no admite avisos.");
  });

  it("avisos push: malformed subscriptions (http, javascript:, empty keys, giant endpoint) are rejected", async () => {
    const f = await listo();
    const { token } = await reservar(f);
    const ok = { p256dh: "BPk_abc-123", auth: "au_th-1" };
    for (const sub of [
      { endpoint: "http://fcm.googleapis.com/x", ...ok },
      { endpoint: "javascript:alert(1)", ...ok },
      { endpoint: "no es una url", ...ok },
      { endpoint: `https://x.test/${"a".repeat(3000)}`, ...ok },
      { endpoint: "https://fcm.googleapis.com/x", p256dh: "", auth: "a" },
      { endpoint: "https://fcm.googleapis.com/x", p256dh: "k", auth: "no base64 !!" },
    ]) {
      await expectRejectedUnchanged(f, () => f.t.mutation(avisosReserva.suscribir, { token, ...sub }), "INVALID_INPUT");
    }
  });

  it("push endpoint: only real Web Push service hosts are accepted; internal or lookalike hosts are INVALID_INPUT", async () => {
    const f = await listo();
    const { token } = await reservar(f);
    const keys = { p256dh: "BPk_abc-123", auth: "au_th-1" };
    for (const endpoint of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://wns2-par02p.notify.windows.com/w/?token=abc",
      "https://web.push.apple.com/abc",
      "https://api.push.apple.com/3/device/abc",
    ]) {
      await f.t.mutation(avisosReserva.suscribir, { token, endpoint, ...keys });
      expect(await f.t.query(avisosReserva.estado, { token })).toMatchObject({ activo: true });
    }
    for (const endpoint of [
      "https://fcm.googleapis.com.evil.test/x",
      "https://evilnotify.windows.com/x",
      "https://notify.windows.com/x",
      "https://fcm.googleapis.com@evil.test/x",
      "https://fcm.googleapis.com:8443/x",
    ]) {
      await expectRejectedUnchanged(f, () => f.t.mutation(avisosReserva.suscribir, { token, endpoint, ...keys }), "INVALID_INPUT");
    }
    for (const endpoint of ["https://169.254.169.254/latest/meta-data", "https://localhost:8443/admin", "https://10.0.0.5/internal"]) {
      await expectRejectedUnchanged(
        f,
        () => f.t.mutation(avisosReserva.suscribir, { token, endpoint, p256dh: "BPk_abc-123", auth: "au_th-1" }),
        "INVALID_INPUT",
      );
    }
  });
});
async function codigoConAlternativas(p: Promise<unknown>) {
  const e = (await p.then(
    () => undefined,
    (x: unknown) => x,
  )) as { data?: { code: string; message?: string; alternativas?: { fecha: string }[] } } | undefined;
  return e?.data;
}

// ═════════════════════════════ 8. TAKE-AWAY ═════════════════════════════
describe("take-away", () => {
  async function abierto(ahora = NOCHE) {
    reloj(ahora);
    const f = await setup();
    const c = await cartaDePrueba(f);
    await f.as("dueno").mutation(api.taConfig, { horario: [{ dia: 4, desde: "20:00", hasta: "00:30" }], preparacionMinutos: 20, anticipacionMinutos: 20 });
    return { f, c };
  }
  const pedido = (c: Carta, extra: Args = {}) => ({
    items: [{ productId: c.milanesa, opciones: [c.jugosa, c.queso], cantidad: 2, notas: "sin sal" }, { productId: c.flan, opciones: [], cantidad: 1 }],
    nombre: "Ana Pérez",
    telefono: "11 1234-5678",
    retiro: { tipo: "lo_antes_posible" },
    ...extra,
  });
  const confirmar = (f: Fixture, a: Args) => f.t.mutation(api.taConfirmar, a);

  it("estado: open, with 15-minute franjas starting after the anticipation", async () => {
    const { f } = await abierto();
    const e = await f.t.query(api.taEstado, {});
    expect(e).toMatchObject({ abierto: true, pausado: false });
    expect(e.franjas.length).toBeGreaterThan(0);
    expect(e.franjas[0]).toBeGreaterThanOrEqual(NOCHE + 20 * 60_000);
  });

  it("confirms without account: prices come from the carta, tracking works and leaks no phone/name/token", async () => {
    const { f, c } = await abierto();
    const { token } = await confirmar(f, pedido(c));
    const s = (await f.t.query(api.taSeguimiento, { token }))!;
    expect(s).toMatchObject({ estado: "pendiente", total: 2 * 900000 + 300000, pedidosAntes: 0 });
    expect(JSON.stringify(s)).not.toMatch(/1234|Ana|\+54/);
    expect(JSON.stringify(s)).not.toContain(token);
  });

  it("an empty cart is rejected", async () => {
    const { f, c } = await abierto();
    await expectRejectedUnchanged(f, () => confirmar(f, pedido(c, { items: [] })), "INVALID_INPUT", PEDIDO_MSG.sinItems);
  });

  it("quantity 0, negative, decimal, 100, NaN or Infinity is rejected; 1 and 99 are valid", async () => {
    const { f, c } = await abierto();
    for (const cantidad of [0, -1, 1.5, 100, 999999, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expectRejectedUnchanged(f, () => confirmar(f, pedido(c, { items: [{ productId: c.agua, opciones: [], cantidad }] })), "INVALID_INPUT", PEDIDO_MSG.cantidad);
    }
    await confirmar(f, pedido(c, { items: [{ productId: c.agua, opciones: [], cantidad: 99 }], telefono: "11 2222-3333" }));
    await confirmar(f, pedido(c, { items: [{ productId: c.agua, opciones: [], cantidad: 1 }], telefono: "11 3333-4444" }));
  });

  it("notes: 141 chars rejected, 140 accepted, whitespace-only dropped, HTML kept as text", async () => {
    const { f, c } = await abierto();
    const con = (notas: string) => pedido(c, { items: [{ productId: c.agua, opciones: [], cantidad: 1, notas }] });
    await expectRejectedUnchanged(f, () => confirmar(f, con("n".repeat(141))), "INVALID_INPUT", PEDIDO_MSG.notas);
    await confirmar(f, con("n".repeat(140)));
    await confirmar(f, pedido(c, { ...con("   \n "), telefono: "11 2222-3333" }));
    await confirmar(f, pedido(c, { ...con("<img src=x onerror=alert(1)>"), telefono: "11 3333-4444" }));
    const { orderItems } = await ordersOf(f);
    expect(orderItems.map((i) => i.notas)).toEqual(["n".repeat(140), undefined, "<img src=x onerror=alert(1)>"]);
  });

  it("notes of 100 emoji (100 characters to the user, limit 140) are accepted", async () => {
    const { f, c } = await abierto();
    await confirmar(f, pedido(c, { items: [{ productId: c.agua, opciones: [], cantidad: 1, notas: "🍟".repeat(100) }] }));
    expect((await ordersOf(f)).orderItems).toHaveLength(1);
  });

  it("name and phone: blank, 1 char, 61 chars, letters-only phone are rejected; emoji/HTML names are plain text", async () => {
    const { f, c } = await abierto();
    for (const nombre of ["", "   ", "A", "x".repeat(61)]) {
      await expectRejectedUnchanged(f, () => confirmar(f, pedido(c, { nombre })), "INVALID_INPUT", MENSAJES_PEDIDO_TAKE_AWAY.nombre);
    }
    for (const telefono of ["", "abc", "12345", "+1 202 555 0100", "11 1234-5678 ext 2"]) {
      await expectRejectedUnchanged(f, () => confirmar(f, pedido(c, { telefono })), "INVALID_INPUT", MENSAJES_PEDIDO_TAKE_AWAY.telefono);
    }
    await confirmar(f, pedido(c, { nombre: "<b>Ana</b> 🍕" }));
    expect((await ordersOf(f)).orders[0].takeAway?.nombre).toBe("<b>Ana</b> 🍕");
  });

  it("price manipulation: an extra 'precio' / 'total' / 'estado' field is rejected by the validator and stores nothing", async () => {
    const { f, c } = await abierto();
    await expect(confirmar(f, pedido(c, { total: 1 }))).rejects.toThrow(/(extra field|Unexpected field)/);
    await expect(confirmar(f, pedido(c, { items: [{ productId: c.agua, opciones: [], cantidad: 1, precio: 1 }] }))).rejects.toThrow(/(extra field|Unexpected field)/);
    expect((await ordersOf(f)).orders).toHaveLength(0);
  });

  it("a product that became unavailable, sold out, or deleted between viewing and confirming is rejected naming the product", async () => {
    const { f, c } = await abierto();
    await f.as("dueno").mutation(carta.products.setActivo, { productId: c.flan, activo: false });
    await expectRejectedUnchanged(f, () => confirmar(f, pedido(c)), "CONFLICT", PEDIDO_MSG.noDisponible("Flan"));
    await f.as("dueno").mutation(api_marcarAgotado, { productId: c.agua, hastaNuevoAviso: true });
    await expectRejectedUnchanged(f, () => confirmar(f, pedido(c, { items: [{ productId: c.agua, opciones: [], cantidad: 1 }] })), "CONFLICT", PEDIDO_MSG.agotado("Agua"));
    await f.as("dueno").mutation(carta.products.eliminar, { productId: c.agua });
    await expectRejectedUnchanged(f, () => confirmar(f, pedido(c, { items: [{ productId: c.agua, opciones: [], cantidad: 1 }] })), "NOT_FOUND");
  });

  it("modifiers: missing required one is rejected naming the product; foreign, repeated and too many options are rejected", async () => {
    const { f, c } = await abierto();
    const con = (opciones: Id<"modifierOptions">[]) => pedido(c, { items: [{ productId: c.milanesa, opciones, cantidad: 1 }] });
    await expectRejectedUnchanged(f, () => confirmar(f, con([])), "INVALID_INPUT", PEDIDO_MSG.incompleto("Milanesa"));
    await expectRejectedUnchanged(f, () => confirmar(f, con([c.queso])), "INVALID_INPUT", PEDIDO_MSG.incompleto("Milanesa"));
    await expectRejectedUnchanged(f, () => confirmar(f, con([c.jugosa, c.cocida])), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => confirmar(f, con([c.jugosa, c.jugosa])), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => confirmar(f, pedido(c, { items: [{ productId: c.agua, opciones: [c.queso], cantidad: 1 }] })), "INVALID_INPUT");
  });

  it("pickup: a past franja, a never-offered one, NaN and a far-future one are rejected", async () => {
    const { f, c } = await abierto();
    for (const en of [NOCHE - 3_600_000, NOCHE + 1, ar("2026-11-19T21:15"), Number.NaN, ar("2027-01-01T21:00"), 0, -1]) {
      await expectRejectedUnchanged(f, () => confirmar(f, pedido(c, { retiro: { tipo: "franja", en } })), "INVALID_INPUT", MENSAJES_TAKE_AWAY.franjaInvalida);
    }
    const [franja] = (await f.t.query(api.taEstado, {})).franjas;
    await confirmar(f, pedido(c, { retiro: { tipo: "franja", en: franja } }));
    expect((await ordersOf(f)).orders[0].takeAway?.retiroEn).toBe(franja);
  });

  it("paused: rejected with the clear message, nothing stored", async () => {
    const { f, c } = await abierto();
    await f.as("encargado").mutation(api.taPausa, { pausado: true });
    await expectRejectedUnchanged(f, () => confirmar(f, pedido(c)), "CONFLICT", MENSAJES_TAKE_AWAY.pausado);
    expect(await f.t.query(api.taEstado, {})).toMatchObject({ abierto: false, pausado: true, franjas: [] });
  });

  it("outside the horario (18:00): rejected with the 'cerrado' message, nothing stored", async () => {
    const { f, c } = await abierto(ar("2026-11-19T18:00"));
    await expectRejectedUnchanged(f, () => confirmar(f, pedido(c)), "CONFLICT", MENSAJES_TAKE_AWAY.cerrado);
    expect(await f.t.query(api.taEstado, {})).toMatchObject({ abierto: false, franjas: [] });
  });

  it("a 3rd unpaid open order on the same phone (any spelling) is refused", async () => {
    const { f, c } = await abierto();
    const otro = (id: Id<"products">) => [{ productId: id, opciones: [] as Id<"modifierOptions">[], cantidad: 1 }];
    // Different carts: the same cart within seconds is a double tap (C2), not a second order.
    await confirmar(f, pedido(c, { telefono: "11 1234-5678" }));
    await confirmar(f, pedido(c, { telefono: "+54 9 11 1234-5678", items: otro(c.agua) }));
    await expectRejectedUnchanged(f, () => confirmar(f, pedido(c, { telefono: "011 15 1234 5678", items: otro(c.flan) })), "CONFLICT", MENSAJES_PEDIDO_TAKE_AWAY.limite);
  });

  it("a double tap on 'Confirmar pedido' creates one order and does not burn the phone's 2-order limit", async () => {
    const { f, c } = await abierto();
    await Promise.allSettled([confirmar(f, pedido(c)), confirmar(f, pedido(c))]);
    expect((await ordersOf(f)).orders).toHaveLength(1);
    const [a, b] = await Promise.all([confirmar(f, pedido(c)), confirmar(f, pedido(c))]);
    expect(a.token).toBe(b.token);
    expect((await ordersOf(f)).orders).toHaveLength(1);
  });

  it("a different cart from the same phone right after is a new order, not a double tap", async () => {
    const { f, c } = await abierto();
    const a = await confirmar(f, pedido(c));
    const b = await confirmar(f, pedido(c, { items: [{ productId: c.agua, opciones: [], cantidad: 1 }] }));
    expect(a.token).not.toBe(b.token);
    expect((await ordersOf(f)).orders).toHaveLength(2);
  });

  it("a cart with exactly the maximum lines is accepted", async () => {
    const { f, c } = await abierto();
    const items = Array.from({ length: LINEAS_MAX }, () => ({ productId: c.agua, opciones: [] as Id<"modifierOptions">[], cantidad: 1 }));
    await confirmar(f, pedido(c, { items }));
    expect((await ordersOf(f)).orders).toHaveLength(1);
  });

  it("a cart with 500 lines is rejected (cap on the number of lines)", async () => {
    const { f, c } = await abierto();
    const items = Array.from({ length: 500 }, () => ({ productId: c.agua, opciones: [] as Id<"modifierOptions">[], cantidad: 1 }));
    await expectRejectedUnchanged(f, () => confirmar(f, pedido(c, { items })), "INVALID_INPUT", PEDIDO_MSG.lineas);
  });

  it("'lo antes posible' near closing is rejected instead of promising a pickup after the bar closes (00:25 + 20 min > 00:30)", async () => {
    const { f, c } = await abierto(ar("2026-11-20T00:25"));
    await expectRejectedUnchanged(f, () => confirmar(f, pedido(c)), "CONFLICT", MENSAJES_TAKE_AWAY.sinTiempo);
  });

  it("seguimiento: nonsense, uppercase, truncated or someone else's token reads null; a mesa order never reads as take-away", async () => {
    const { f, c } = await abierto();
    const { token } = await confirmar(f, pedido(c));
    for (const t of ["", "abc", token.toUpperCase(), token.slice(1), `${token}0`, "0".repeat(32), "x".repeat(10_000)]) {
      expect(await f.t.query(api.taSeguimiento, { token: t }), t.slice(0, 8)).toBeNull();
    }
    expect(await f.t.query(api.recibosPorToken, { token: "x".repeat(65) })).toBeNull();
  });

  it("seguimiento: 'pedidos antes' counts only older queue orders", async () => {
    const { f, c } = await abierto();
    const a = await confirmar(f, pedido(c, { telefono: "11 1111-1111" }));
    const b = await confirmar(f, pedido(c, { telefono: "11 2222-2222" }));
    expect(await f.t.query(api.taSeguimiento, { token: a.token })).toMatchObject({ pedidosAntes: 0 });
    expect(await f.t.query(api.taSeguimiento, { token: b.token })).toMatchObject({ pedidosAntes: 1 });
  });

  it("cancel by the customer: only while pendiente; twice, after the bar accepted and with garbage tokens are rejected", async () => {
    const { f, c } = await abierto();
    const { token } = await confirmar(f, pedido(c));
    await f.t.mutation(api.taCancelar, { token });
    expect(await f.t.query(api.taSeguimiento, { token })).toMatchObject({ estado: "cancelado" });
    const e = await rechazadoSinCambios(f, () => f.t.mutation(api.taCancelar, { token }), ["INVALID_TRANSITION"]);
    expect(e.message).toBeDefined();
    for (const t of ["", "abc", "0".repeat(32)]) await rechazadoSinCambios(f, () => f.t.mutation(api.taCancelar, { token: t }), ["NOT_FOUND"]);
    const otro = await confirmar(f, pedido(c, { telefono: "11 2222-2222" }));
    const id = (await ordersOf(f)).orders.find((o) => o.takeAway?.token === otro.token)!._id;
    await f.as("mozo").mutation(api.atenderPedido, { orderId: id, estado: "aceptado" });
    await expectRejectedUnchanged(f, () => f.t.mutation(api.taCancelar, { token: otro.token }), "INVALID_TRANSITION", MENSAJES_PEDIDO_TAKE_AWAY.noCancelable);
  });

  it("cancelling an already-cancelled order says so instead of 'El bar ya aceptó tu pedido'", async () => {
    const { f, c } = await abierto();
    const { token } = await confirmar(f, pedido(c));
    await f.t.mutation(api.taCancelar, { token });
    const e = await codigoDe(f.t.mutation(api.taCancelar, { token }));
    expect(e.message).toBe(MENSAJES_PEDIDO_TAKE_AWAY.yaCancelado);
  });

  it("pagar online / en el local on a pay-at-pickup order is rejected; nonsense tokens are NOT_FOUND", async () => {
    const { f, c } = await abierto();
    const { token } = await confirmar(f, pedido(c));
    await rechazadoSinCambios(f, () => f.t.mutation(api.taPagarOnline, { token }), ["CONFLICT", "INVALID_TRANSITION"]);
    await rechazadoSinCambios(f, () => f.t.mutation(api.taPagarLocal, { token }), ["CONFLICT", "INVALID_TRANSITION"]);
    for (const t of ["", "zzz"]) {
      await rechazadoSinCambios(f, () => f.t.mutation(api.taPagarOnline, { token: t }), ["NOT_FOUND"]);
      await rechazadoSinCambios(f, () => f.t.mutation(api.taPagarLocal, { token: t }), ["NOT_FOUND"]);
    }
  });

  it("paying online without Mercado Pago configured is refused with the take-away-appropriate message", async () => {
    const { f, c } = await abierto();
    vi.stubEnv("MP_ACCESS_TOKEN", "");
    await expectRejectedUnchanged(f, () => confirmar(f, pedido(c, { pago: "online" })), "CONFLICT", MENSAJES_PAGO_ONLINE.noDisponible);
  });

  it("an online order waits out of the queue: seguimiento says it waits for payment, cancel by the customer works", async () => {
    const { f, c } = await abierto();
    const { token } = await confirmar(f, pedido(c, { pago: "online" }));
    const s = (await f.t.query(api.taSeguimiento, { token }))!;
    expect(s).toMatchObject({ pago: "online", pedidosAntes: 0 });
    await f.t.mutation(api.taPagarLocal, { token });
    expect(await f.t.query(api.taSeguimiento, { token })).toMatchObject({ pago: "al_retirar", estado: "pendiente" });
  });
});

// ═════════════════════════════ 9. VIANDAS ═════════════════════════════
describe("viandas", () => {
  const HOY = "2026-11-19";
  const MANANA = "2026-11-20";
  const PASADO = "2026-11-21";
  const milanesaV = { nombre: "Milanesa", precio: 850000, cupo: 3, guarniciones: ["Puré", "Ensalada"] };
  const tartaV = { nombre: "Tarta de verdura", precio: 700000, cupo: 5, guarniciones: [] as string[] };

  async function dia(f: Fixture, fecha: string, platos = [milanesaV]) {
    const ids: Id<"viandaPlatos">[] = [];
    for (const p of platos) ids.push(await f.as("dueno").mutation(api.vAgregarPlato, { fecha, ...p }));
    return ids;
  }
  async function cliente(f: Fixture, key = "ana", telefono: string | null = "+54 11 5555-1234") {
    const c = f.asIdentity(key, { email: `${key}@cliente.com`, emailVerified: true, name: key });
    await c.mutation(api.ensureUser, {});
    await c.mutation(api.register, { nombre: "Ana Pérez", politicaVersion: PRIVACY_POLICY_VERSION, ...(telefono ? { telefono } : {}) });
    return c;
  }
  async function inicio(ahora = MANANA_TEMPRANO) {
    reloj(ahora);
    const f = await setup();
    return f;
  }
  const platoDe = (f: Fixture, id: Id<"viandaPlatos">) => f.t.run((ctx) => ctx.db.get(id));
  const ordenes = (f: Fixture) => f.t.run((ctx) => ctx.db.query("orders").collect());
  const pedido = (platoId: Id<"viandaPlatos">, extra: Args = {}) => ({ platoId, guarnicion: "Puré", cantidad: 1, ...extra });

  it("menus is public: today and tomorrow with platos, cupo left; the day after tomorrow is not listed", async () => {
    const f = await inicio();
    await dia(f, HOY, [milanesaV, tartaV]);
    await dia(f, MANANA);
    await dia(f, PASADO);
    const m = await f.t.query(api.vMenus, {});
    expect(m.map((x) => x.fecha)).toEqual([HOY, MANANA]);
    expect(m[0].platos.map((p) => p.disponibles)).toEqual([3, 5]);
  });

  it("anonymous callers can not order; a signed-in user without a customer profile can not either", async () => {
    const f = await inicio();
    const [mila] = await dia(f, HOY);
    await expectRejectedUnchanged(f, () => f.t.mutation(api.vPedir, pedido(mila)), "UNAUTHENTICATED");
    const sinPerfil = f.asIdentity("nuevo", { email: "nuevo@cliente.com", emailVerified: true, name: "nuevo" });
    await sinPerfil.mutation(api.ensureUser, {});
    const data = await codigoDe(sinPerfil.mutation(api.vPedir, pedido(mila)));
    expect(["NOT_FOUND", "FORBIDDEN"]).toContain(data.code);
    expect((await platoDe(f, mila))?.reservados).toBe(0);
    expect(await ordenes(f)).toHaveLength(0);
  });

  it("orders: takes the cupo, snapshot of the price, never a client price", async () => {
    const f = await inicio();
    const [mila] = await dia(f, HOY);
    const ana = await cliente(f);
    await ana.mutation(api.vPedir, pedido(mila, { cantidad: 2 }));
    expect((await platoDe(f, mila))?.reservados).toBe(2);
    expect((await ana.query(api.vMisPedidos, {}))[0]).toMatchObject({ total: 2 * 850000, estado: "aceptado", cancelable: true });
    await expect(ana.mutation(api.vPedir, { ...pedido(mila), precio: 1 })).rejects.toThrow(/(extra field|Unexpected field)/);
  });

  it("quantity 0, negative, decimal, 11, 999999, NaN, Infinity is rejected; the cupo is untouched", async () => {
    const f = await inicio();
    const [mila] = await dia(f, HOY);
    const ana = await cliente(f);
    for (const cantidad of [0, -1, 1.5, 11, 999999, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expectRejectedUnchanged(f, () => ana.mutation(api.vPedir, pedido(mila, { cantidad })), "INVALID_INPUT", MENSAJES_VIANDAS.cantidadInvalida);
    }
    expect((await platoDe(f, mila))?.reservados).toBe(0);
  });

  it("guarnición: required when the plato has some, must be one of them, forbidden when it has none", async () => {
    const f = await inicio();
    const [mila, tarta] = await dia(f, HOY, [milanesaV, tartaV]);
    const ana = await cliente(f);
    for (const guarnicion of [undefined, "", "Papas fritas", "puré", "<b>Puré</b>"]) {
      const a = { platoId: mila, cantidad: 1, ...(guarnicion === undefined ? {} : { guarnicion }) };
      await expectRejectedUnchanged(f, () => ana.mutation(api.vPedir, a), "INVALID_INPUT", MENSAJES_VIANDAS.guarnicionAjena);
    }
    await expectRejectedUnchanged(f, () => ana.mutation(api.vPedir, { platoId: tarta, cantidad: 1, guarnicion: "Puré" }), "INVALID_INPUT", MENSAJES_VIANDAS.guarnicionAjena);
    await ana.mutation(api.vPedir, { platoId: tarta, cantidad: 1 });
  });

  it("phone: missing everywhere or invalid is rejected; the order's phone wins over the profile's", async () => {
    const f = await inicio();
    const [mila] = await dia(f, HOY);
    const sinTel = await cliente(f, "sintel", null);
    await expectRejectedUnchanged(f, () => sinTel.mutation(api.vPedir, pedido(mila)), "INVALID_INPUT", MENSAJES_VIANDAS.sinTelefono);
    await expectRejectedUnchanged(f, () => sinTel.mutation(api.vPedir, pedido(mila, { telefono: "   " })), "INVALID_INPUT", MENSAJES_VIANDAS.sinTelefono);
    await expectRejectedUnchanged(f, () => sinTel.mutation(api.vPedir, pedido(mila, { telefono: "abc" })), "INVALID_INPUT", MENSAJES_VIANDAS.telefonoInvalido);
    await sinTel.mutation(api.vPedir, pedido(mila, { telefono: "11 5555-9999" }));
    expect((await ordenes(f))[0].vianda?.telefono).toBe("+541155559999");
  });

  it("the profile rejects a phone ('12345') that viandas would reject, so a saved profile phone is always usable", async () => {
    const f = await inicio();
    const [mila] = await dia(f, HOY);
    const registro = await cliente(f, "corto", "12345").then(
      (c) => ({ c }),
      (e: { data?: { code?: string } }) => e,
    );
    expect(registro).toMatchObject({ data: { code: "INVALID_INPUT" } });
    // A valid phone registers and orders fine.
    const ok = await cliente(f, "largo", "11 5555-1234");
    await ok.mutation(api.vPedir, pedido(mila));
  });

  it("outside the window (day after tomorrow), after the cierre and unknown/removed platos are rejected", async () => {
    const f = await inicio();
    const [hoy] = await dia(f, HOY);
    const [pasado] = await dia(f, PASADO);
    const [, borrable] = await dia(f, MANANA, [milanesaV, tartaV]);
    const ana = await cliente(f);
    await expectRejectedUnchanged(f, () => ana.mutation(api.vPedir, pedido(pasado)), "CONFLICT", MENSAJES_VIANDAS.fueraDeVentana);
    await f.as("dueno").mutation(api.vQuitarPlato, { platoId: borrable });
    await expectRejectedUnchanged(f, () => ana.mutation(api.vPedir, { platoId: borrable, cantidad: 1 }), "NOT_FOUND");
    vi.setSystemTime(ar(`${HOY}T11:00`));
    const e = await codigoDe(ana.mutation(api.vPedir, pedido(hoy)));
    expect(e).toMatchObject({ code: "CONFLICT" });
    expect(e.message).toContain(MENSAJES_VIANDAS.cerrado);
    expect(e.message).toContain("Próximo día disponible: viernes 20/11");
    expect((await platoDe(f, hoy))?.reservados).toBe(0);
  });

  it("cupo: asking for more than left is refused with the exact count; the last viandas are not sold twice", async () => {
    const f = await inicio();
    const [mila] = await dia(f, HOY);
    const ana = await cliente(f, "ana");
    const beto = await cliente(f, "beto");
    await expectRejectedUnchanged(f, () => ana.mutation(api.vPedir, pedido(mila, { cantidad: 4 })), "CONFLICT", MENSAJES_VIANDAS.pocoCupo(3));
    await ana.mutation(api.vPedir, pedido(mila, { cantidad: 2 }));
    const resultados = await Promise.allSettled([beto.mutation(api.vPedir, pedido(mila, { cantidad: 1 })), ana.mutation(api.vPedir, pedido(mila, { cantidad: 1 }))]);
    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await rechazadoSinCambios(f, () => beto.mutation(api.vPedir, pedido(mila)), ["CONFLICT"]);
    expect((await platoDe(f, mila))?.reservados).toBe(3);
  });

  it("cancel: gives the cupo back once; twice is rejected and does not free it twice; somebody else's token is NOT_FOUND", async () => {
    const f = await inicio();
    const [mila] = await dia(f, HOY);
    const ana = await cliente(f, "ana");
    const beto = await cliente(f, "beto");
    const { token } = await ana.mutation(api.vPedir, pedido(mila, { cantidad: 2 }));
    await rechazadoSinCambios(f, () => beto.mutation(api.vCancelar, { token }), ["NOT_FOUND"]);
    for (const t of ["", "abc", "0".repeat(32)]) await rechazadoSinCambios(f, () => ana.mutation(api.vCancelar, { token: t }), ["NOT_FOUND"]);
    await ana.mutation(api.vCancelar, { token });
    expect((await platoDe(f, mila))?.reservados).toBe(0);
    await rechazadoSinCambios(f, () => ana.mutation(api.vCancelar, { token }), ["INVALID_TRANSITION"]);
    expect((await platoDe(f, mila))?.reservados).toBe(0);
  });

  it("cancel after the cierre is refused", async () => {
    const f = await inicio();
    const [mila] = await dia(f, HOY);
    const ana = await cliente(f);
    const { token } = await ana.mutation(api.vPedir, pedido(mila));
    vi.setSystemTime(ar(`${HOY}T11:00`));
    await expectRejectedUnchanged(f, () => ana.mutation(api.vCancelar, { token }), "CONFLICT", MENSAJES_VIANDAS.cancelarCerrado);
    expect((await ana.query(api.vMisPedidos, {}))[0]).toMatchObject({ cancelable: false });
  });

  it("pagar online / en el local on a pay-at-pickup order, with nonsense or foreign tokens, is rejected", async () => {
    const f = await inicio();
    const [mila] = await dia(f, HOY);
    const ana = await cliente(f, "ana");
    const beto = await cliente(f, "beto");
    const { token } = await ana.mutation(api.vPedir, pedido(mila));
    await rechazadoSinCambios(f, () => ana.mutation(api.vPagarOnline, { token }), ["CONFLICT", "INVALID_TRANSITION"]);
    await rechazadoSinCambios(f, () => ana.mutation(api.vPagarLocal, { token }), ["CONFLICT", "INVALID_TRANSITION"]);
    await rechazadoSinCambios(f, () => beto.mutation(api.vPagarOnline, { token }), ["NOT_FOUND"]);
    await rechazadoSinCambios(f, () => beto.mutation(api.vPagarLocal, { token }), ["NOT_FOUND"]);
  });

  it("misPedidos shows only my orders; recibos porToken of a vianda token of someone else is not readable through misRecibos", async () => {
    const f = await inicio();
    const [mila] = await dia(f, HOY);
    const ana = await cliente(f, "ana");
    const beto = await cliente(f, "beto");
    await ana.mutation(api.vPedir, pedido(mila));
    expect(await beto.query(api.vMisPedidos, {})).toEqual([]);
    expect(await beto.query(api.misRecibos, {})).toEqual([]);
  });
});

// ═════════════════════════════ 10. CUSTOMERS (perfil del cliente) ═════════════════════════════
describe("customers: the diner's own profile", () => {
  const ana = async (f: Fixture) => {
    const c = f.asIdentity("ana", { email: "ana@cliente.com", emailVerified: true, name: "Ana" });
    await c.mutation(api.ensureUser, {});
    return c;
  };
  beforeEach(() => reloj(NOCHE));

  it("me is null before registering; register stores consent; registering twice is CONFLICT", async () => {
    const f = await setup();
    const c = await ana(f);
    expect(await c.query(api.me, {})).toBeNull();
    await c.mutation(api.register, { nombre: "Ana", politicaVersion: PRIVACY_POLICY_VERSION, telefono: "11 5555-1234" });
    expect(await c.query(api.me, {})).toMatchObject({ nombre: "Ana", telefono: "11 5555-1234", consentimiento: { version: PRIVACY_POLICY_VERSION } });
    await expectRejectedUnchanged(f, () => c.mutation(api.register, { nombre: "Otra", politicaVersion: PRIVACY_POLICY_VERSION }), "CONFLICT");
  });

  it("register: stale policy, blank, 101-char name or garbage phone are rejected", async () => {
    const f = await setup();
    const c = await ana(f);
    const base = { nombre: "Ana", politicaVersion: PRIVACY_POLICY_VERSION };
    await expectRejectedUnchanged(f, () => c.mutation(api.register, { ...base, politicaVersion: "1999-01-01" }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => c.mutation(api.register, { ...base, politicaVersion: "" }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => c.mutation(api.register, { ...base, nombre: "   " }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => c.mutation(api.register, { ...base, nombre: "n".repeat(101) }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => c.mutation(api.register, { ...base, telefono: "abc" }), "INVALID_INPUT");
    expect(await c.query(api.me, {})).toBeNull();
  });

  it("update: nothing to change, blank name, bad email and bad phone are rejected; a valid change is stored trimmed", async () => {
    const f = await setup();
    const c = await ana(f);
    await c.mutation(api.register, { nombre: "Ana", politicaVersion: PRIVACY_POLICY_VERSION });
    await expectRejectedUnchanged(f, () => c.mutation(api.update, {}), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => c.mutation(api.update, { nombre: "  " }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => c.mutation(api.update, { email: "no-es-email" }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => c.mutation(api.update, { telefono: "xx" }), "INVALID_INPUT");
    expect(await c.mutation(api.update, { nombre: "  Ana María  " })).toMatchObject({ nombre: "Ana María" });
  });

  it("anonymous callers can not read or write a profile", async () => {
    const f = await setup();
    await expectError(f.t.query(api.me, {}), "UNAUTHENTICATED");
    await expectError(f.t.mutation(api.register, { nombre: "x", politicaVersion: PRIVACY_POLICY_VERSION }), "UNAUTHENTICATED");
    await expectError(f.t.mutation(api.update, { nombre: "x" }), "UNAUTHENTICATED");
    await expectError(f.t.query(api.misRecibos, {}), "UNAUTHENTICATED");
  });

  it("delete account: anonymizes, is idempotent, anonymous is UNAUTHENTICATED; staff keep their user row", async () => {
    const f = await setup();
    const c = await ana(f);
    await c.mutation(api.register, { nombre: "Ana", politicaVersion: PRIVACY_POLICY_VERSION, telefono: "11 5555-1234" });
    await expectError(f.t.mutation(api.requestDeletion, {}), "UNAUTHENTICATED");
    expect(await c.mutation(api.requestDeletion, {})).toEqual({ esPersonal: false });
    expect(await c.mutation(api.requestDeletion, {})).toEqual({ esPersonal: false });
    const clientes = await f.t.run((ctx) => ctx.db.query("customers").collect());
    expect(clientes[0]).toMatchObject({ nombre: "Cliente anonimizado" });
    expect(clientes[0].telefono).toBeUndefined();
    expect(await f.as("mozo").mutation(api.requestDeletion, {})).toEqual({ esPersonal: true });
    expect(await f.t.run((ctx) => ctx.db.get(f.users.mozo))).not.toBeNull();
  });
});

// ═════════════════════════════ 11. RECIBOS + PROMOS PÚBLICAS ═════════════════════════════
describe("recibos y promos públicas", () => {
  it("recibos por token: unknown or oversize tokens read null, a take-away order without payment has no receipts", async () => {
    reloj(NOCHE);
    const f = await setup();
    for (const token of ["", "abc", "0".repeat(32), "x".repeat(65), "x".repeat(100_000)]) {
      expect(await f.t.query(api.recibosPorToken, { token }), token.slice(0, 6)).toBeNull();
    }
  });

  it("promos vigentes: nothing without promos; a paused or expired one never shows; only public fields", async () => {
    reloj(NOCHE);
    const f = await setup();
    expect(await f.t.query(api.vigentes, {})).toEqual([]);
    const c = await cartaDePrueba(f);
    const base = {
      nombre: "Jueves de flan",
      tipo: "porcentaje",
      valor: 20,
      alcance: "producto",
      productIds: [c.flan],
      vigenciaDesde: "2026-11-01",
      vigenciaHasta: "2026-11-30",
      dias: [4],
      horaDesde: "20:00",
      horaHasta: "23:00",
      usosUsados: 7,
      estado: "activa",
      creadoPor: f.users.dueno,
      creadoEn: 1,
      actualizadoPor: f.users.dueno,
      actualizadoEn: 1,
    };
    const ins = (over: Record<string, unknown>) => f.t.run((ctx) => ctx.db.insert("promos", { ...base, ...over } as never));
    await ins({});
    await ins({ nombre: "Pausada", estado: "pausada" });
    await ins({ nombre: "Vencida", vigenciaHasta: "2026-11-10" });
    await ins({ nombre: "Otro día", dias: [2] });
    await ins({ nombre: "Agotada", limiteUsos: 7 });
    await ins({ nombre: "Borrada", eliminada: true });
    const r = await f.t.query(api.vigentes, {});
    expect(r.map((p) => p.nombre)).toEqual(["Jueves de flan"]);
    expect(Object.keys(r[0]).sort()).toEqual(["alcance", "aplicaA", "horaDesde", "horaHasta", "nombre", "tipo", "valor"]);
    expect(r[0].aplicaA).toEqual(["Flan"]);
  });
});

// ═════════════════════════════ 12. STAFF-ONLY DATA vs DINERS ═════════════════════════════
describe("staff-only data is closed to anonymous callers and to a diner's table token", () => {
  it("every staff query rejects an anonymous caller with UNAUTHENTICATED", async () => {
    const s = await salon();
    const orderId = s.orden!;
    const mesaId = s.mesa3 as string;
    const staffQueries: [string, Args][] = [
      ["orders:obtener", { orderId }],
      ["comandas:cuenta", { mesaId }],
      ["comandas:mesa", { mesaId }],
      ["salon:mesas", {}],
      ["pagosMesa:estadoDeMesa", { mesaId }],
      ["pagosMesa:cotizarMesa", { mesaId, forma: "todo" }],
      ["pagosMesa:cobrosDeMesa", { mesaId }],
      ["mesas:dispositivos", { sessionId: s.s3 }],
      ["mesas:solicitudes", { sessionId: s.s3 }],
      ["takeaway:configuracion", {}],
      ["reservasPanel:agenda", { fecha: "2026-11-19" }],
      ["reservasPanel:configuracion", {}],
      ["recibos:delPedido", { orderId }],
      ["viandasMenu:semana", { desde: "2026-11-19" }],
      ["viandasMenu:configuracion", {}],
    ];
    for (const [name, args] of staffQueries) {
      await expectError(s.f.t.query(qry(name), args), "UNAUTHENTICATED");
    }
  });

  it("every staff mutation rejects an anonymous caller with UNAUTHENTICATED and changes nothing", async () => {
    const s = await salon();
    const orderId = s.orden!;
    const mesaId = s.mesa3 as string;
    const pendiente = await s.f.t.mutation(api.solicitar, { qrId: s.qr3, dispositivo: "dispositivo-p-0009" });
    expect(pendiente.ok).toBe(true);
    const acceso = (await accesosDe(s.f)).find((a) => a.estado === "pendiente")!;
    const staffMutations: [string, Args][] = [
      ["orders:crear", { canal: "mesa", items: [] }],
      ["orders:cancelar", { orderId, motivo: "x" }],
      ["comandas:enviar", { mesaId: s.mesa3, clave: claveEnvio(), items: [] }],
      ["comandas:cobrar", { mesaId, medio: "efectivo" }],
      ["pagosMesa:cobrarManual", { mesaId, medio: "efectivo", clave: clavePago(), forma: "todo" }],
      ["mesas:abrir", { mesaId: s.mesa5, comensales: 2 }],
      ["mesas:cerrar", { sessionId: s.s3, motivo: "x" }],
      ["mesas:aceptar", { accesoId: acceso._id }],
      ["mesas:rechazar", { accesoId: acceso._id }],
      ["mesas:revocar", { accesoId: s.accesoA }],
      ["llamados:voyMesa", { sessionId: s.s3 }],
      ["personas:crear", { mesaId: s.mesa3, nombre: "Intruso" }],
      ["takeaway:cambiarPausa", { pausado: true }],
    ];
    const antes = await s.f.snapshot();
    for (const [name, args] of staffMutations) {
      const data = await codigoDe(s.f.t.mutation(mut(name), args));
      expect(data.code, name).toBe("UNAUTHENTICATED");
    }
    expect(await s.f.snapshot()).toEqual(antes);
  });

  it("a signed-in customer without membership can not accept their own table access or read staff data", async () => {
    const s = await salon();
    const c = s.f.asIdentity("ana", { email: "ana@cliente.com", emailVerified: true, name: "Ana" });
    await c.mutation(api.ensureUser, {});
    const pend = await s.f.t.mutation(api.solicitar, { qrId: s.qr3, dispositivo: "dispositivo-p-0009" });
    expect(pend.ok).toBe(true);
    const acceso = (await accesosDe(s.f)).find((a) => a.estado === "pendiente")!;
    await rechazadoSinCambios(s.f, () => c.mutation(api.aceptar, { accesoId: acceso._id }), ["FORBIDDEN", "NOT_FOUND"]);
    await rechazadoSinCambios(s.f, () => c.mutation(api.cerrar, { sessionId: s.s3, motivo: "x" }), ["FORBIDDEN", "NOT_FOUND"]);
    expect(["FORBIDDEN", "NOT_FOUND"]).toContain((await codigoDe(c.query(qry("orders:obtener"), { orderId: s.orden }))).code);
    expect(["FORBIDDEN", "NOT_FOUND"]).toContain((await codigoDe(c.query(qry("pagosMesa:estadoDeMesa"), { mesaId: s.mesa3 }))).code);
  });

  it("the table diner's token is not a staff credential: it can not mark 'Cobrado' on their own pending cash request", async () => {
    const s = await salon();
    const r = (await pedirPago(s)) as { pagoId: Id<"payments"> };
    await expectRejectedUnchanged(s.f, () => s.f.t.mutation(api.confirmarPedido, { pagoId: r.pagoId }), "UNAUTHENTICATED");
    expect((await pagosDe(s.f))[0].estado).toBe("pending");
  });
});
