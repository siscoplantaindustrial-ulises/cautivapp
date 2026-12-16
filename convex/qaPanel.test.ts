// @vitest-environment edge-runtime
/**
 * blindaje-qa T4 (S1-S3, S5): QA pass of the PANEL actor (owner / admin back office).
 * Every panel option is exercised through the public API, plus "anti-tontos" abuse cases.
 * Phase 1 is RED discovery: tests named `BUG: ...` fail on purpose and are the evidence of a bug.
 */
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { MSG, expectError, setup, type Fixture, type UserKey } from "./_test/access.fixture";
import { carta, categoria, producto } from "./_test/carta.helper";
import { cartaDePrueba, pedidos } from "./_test/orders.helper";
import { AHORA, CONFIG, RESERVA, ar, configurar, todas as todasReservas } from "./_test/reservas.helper";

const mut = (name: string) => makeFunctionReference<"mutation">(name);
const qry = (name: string) => makeFunctionReference<"query">(name);

const rp = {
  agenda: qry("reservasPanel:agenda"),
  crear: mut("reservasPanel:crear"),
  marcarLlegada: mut("reservasPanel:marcarLlegada"),
  cancelar: mut("reservasPanel:cancelar"),
  marcarNoPresentada: mut("reservasPanel:marcarNoPresentada"),
  configuracion: qry("reservasPanel:configuracion"),
  guardarConfiguracion: mut("reservasPanel:guardarConfiguracion"),
};

const fn = {
  aumentoPrevia: qry("aumento:vistaPreviaAumento"),
  aumentoAplicar: mut("aumento:aplicarAumento"),
  salonSectores: qry("salon:sectores"),
  salonMesas: qry("salon:mesas"),
  crearSector: mut("salon:crearSector"),
  actualizarSector: mut("salon:actualizarSector"),
  crearMesas: mut("salon:crearMesas"),
  actualizarMesa: mut("salon:actualizarMesa"),
  setMesaActiva: mut("salon:setMesaActiva"),
  abrirMesa: mut("mesas:abrir"),
  takeColaPanel: qry("takeawayPanel:cola"),
  taAceptar: mut("takeawayPanel:aceptar"),
  taRechazar: mut("takeawayPanel:rechazar"),
  taEntregar: mut("takeawayPanel:entregarYCobrar"),
  taConfig: qry("takeaway:configuracion"),
  taGuardarConfig: mut("takeaway:guardarConfiguracion"),
  taPausa: mut("takeaway:cambiarPausa"),
  vLista: qry("viandasPanel:lista"),
  vListo: mut("viandasPanel:marcarListo"),
  vEntregar: mut("viandasPanel:entregarYCobrar"),
  vCancelar: mut("viandasPanel:cancelar"),
  mSemana: qry("viandasMenu:semana"),
  mConfig: qry("viandasMenu:configuracion"),
  mGuardarConfig: mut("viandasMenu:guardarConfiguracion"),
  mAgregar: mut("viandasMenu:agregarPlato"),
  mEditar: mut("viandasMenu:editarPlato"),
  mQuitar: mut("viandasMenu:quitarPlato"),
  mCopiar: mut("viandasMenu:copiarDia"),
  promoListar: qry("promos:listar"),
  promoCrear: mut("promos:crear"),
  promoActualizar: mut("promos:actualizar"),
  promoEstado: mut("promos:cambiarEstado"),
  promoEliminar: mut("promos:eliminar"),
  promoPrevia: qry("promos:vistaPreviaPromo"),
  limites: qry("configuracion:limitesDescuento"),
  guardarLimites: mut("configuracion:guardarLimitesDescuento"),
  pendientes: qry("descuentos:pendientes"),
  devLista: qry("devoluciones:lista"),
  devolver: mut("devoluciones:devolver"),
  resolver: mut("devoluciones:resolverRevision"),
  rolesList: qry("roles:list"),
  rolesCreate: mut("roles:create"),
  rolesUpdate: mut("roles:update"),
  staffList: qry("staff:list"),
  staffInvite: mut("staff:invite"),
  staffChangeRole: mut("staff:changeRole"),
  staffDeactivate: mut("staff:deactivate"),
  staffReactivate: mut("staff:reactivate"),
  staffRevoke: mut("staff:revokeInvitation"),
  staffExtra: mut("staff:setExtraPermissions"),
  staffSectores: qry("staff:sectores"),
  staffSetSectors: mut("staff:setSectors"),
  auditList: qry("audit:list"),
  auditActores: qry("audit:actores"),
  contadores: qry("panel:contadores"),
  ensureUser: mut("users:ensureUser"),
};

const HOY = "2026-11-19";
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
});
beforeEach(() => vi.stubEnv("MP_ACCESS_TOKEN", "TEST-secret-token"));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});


/** Rejected with `code` (and `message` when given) and every observed table unchanged. */
const snap = async (f: Fixture) => ({
  base: await f.snapshot(),
  promos: await f.t.run((ctx) => ctx.db.query("promos").collect()),
  refunds: await f.t.run((ctx) => ctx.db.query("refunds").collect()),
  platos: await f.t.run((ctx) => ctx.db.query("viandaPlatos").collect()),
});
async function expectRejectedUnchanged(f: Fixture, call: () => Promise<unknown>, code: string, message?: string) {
  const before = await snap(f);
  const error = (await call().then(
    () => undefined,
    (e: unknown) => e ?? new Error("rejected without a value"),
  )) as { data?: { code?: string; message?: string } } | undefined;
  expect(error, "expected the call to be rejected").toBeDefined();
  expect(error?.data?.code).toBe(code);
  if (message !== undefined) expect(error?.data?.message).toBe(message);
  expect(await snap(f)).toEqual(before);
}

const page = { numItems: 50, cursor: null };
const auditRows = (f: Fixture) => f.t.run((ctx) => ctx.db.query("auditLog").collect());
const dueno = (f: Fixture) => f.as("dueno");
const cfgRow = (f: Fixture) => f.t.run((ctx) => ctx.db.query("configuracion").first());

/** Takeaway / vianda / payment rows inserted straight in the tables (their creation flows have own tests). */
const cartas = new WeakMap<Fixture, Awaited<ReturnType<typeof cartaDePrueba>>>();
const cartaDe = async (f: Fixture) => {
  let c = cartas.get(f);
  if (c === undefined) {
    c = await cartaDePrueba(f);
    cartas.set(f, c);
  }
  return c;
};
async function pedidoTakeAway(f: Fixture, estado: Doc<"orders">["estado"], x: { pago?: "al_retirar" | "online"; aprobado?: boolean } = {}) {
  const c = await cartaDe(f);
  const { id } = await f.as("dueno").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.agua, opciones: [], cantidad: 1 }] });
  await f.t.run((ctx) =>
    ctx.db.patch(id, {
      canal: "takeaway",
      estado,
      takeAway: {
        token: `ta${Math.random()}`.slice(0, 12),
        nombre: "Ana",
        telefono: "+541112345678",
        retiroEn: 1,
        loAntesPosible: true,
        pago: x.pago ?? "al_retirar",
        ...(x.aprobado ? { pagoAprobadoEn: 1 } : {}),
      },
    }),
  );
  return id;
}
async function pedidoVianda(f: Fixture, estado: Doc<"orders">["estado"], x: { fecha?: string; cantidad?: number } = {}) {
  return f.t.run(async (ctx) => {
    const customerId = await ctx.db.insert("customers", { nombre: "Ana", consentimiento: { version: "v1", fecha: 1 }, actualizadoEn: 1 });
    const menuId = await ctx.db.insert("viandaMenus", { fecha: x.fecha ?? HOY });
    const platoId = await ctx.db.insert("viandaPlatos", { menuId, nombre: "Milanesa", precio: 5000, cupo: 8, reservados: x.cantidad ?? 1, guarniciones: [], orden: 0 });
    const orderId = await ctx.db.insert("orders", {
      canal: "vianda",
      estado,
      vianda: {
        token: `v${Math.random()}`.slice(0, 12),
        customerId,
        nombre: "Ana",
        telefono: "+541112345678",
        fecha: x.fecha ?? HOY,
        franja: { desde: "12:00", hasta: "14:00" },
        platoId,
        plato: "Milanesa",
        cantidad: x.cantidad ?? 1,
        precioUnitario: 5000,
        pago: "al_retirar",
      },
    });
    return { orderId, platoId };
  });
}
let k = 0;
const pagoDe = (f: Fixture, orderId: Id<"orders">, x: Partial<Doc<"payments">> = {}) =>
  f.t.run((ctx) =>
    ctx.db.insert("payments", {
      orderId,
      monto: 10000,
      moneda: "ARS",
      medio: "efectivo",
      estado: "approved",
      idempotencyKey: `qa${++k}`,
      creadoEn: 1,
      actualizadoEn: 1,
      ...x,
    }),
  );
const pagoDoc = (f: Fixture, id: Id<"payments">) => f.t.run((ctx) => ctx.db.get(id));
/** Mercado Pago stub for the refund POST: a number is an HTTP status, "red" a network failure (never the real API). */
function stubMp(respuesta: number | "red" | Record<string, unknown> = { id: "ORD1", status: "processed", status_detail: "refunded", transactions: { refunds: [{ id: "REF1" }] } }) {
  const llamadas: { method: string; idempotencyKey: string | undefined }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      llamadas.push({ method: init.method ?? "GET", idempotencyKey: (init.headers as Record<string, string>)["X-Idempotency-Key"] });
      if (respuesta === "red") throw new TypeError("fetch failed");
      if (typeof respuesta === "number") return new Response(null, { status: respuesta });
      return Response.json(respuesta);
    }),
  );
  return { llamadas };
}
const refundsDe = (f: Fixture) => f.t.run((ctx) => ctx.db.query("refunds").collect());

/* ------------------------------------------------------------------ */
/* 1. Server-side permission matrix (privilege escalation, docs/testing.md) */
/* ------------------------------------------------------------------ */

type Ref = ReturnType<typeof mut> | ReturnType<typeof qry>;
type Entry = { name: string; kind: "query" | "mutation"; ref: Ref; args: Record<string, unknown>; denied: UserKey[] };

async function mundoMatriz() {
  const f = await setup();
  await configurar(f);
  const c = await cartaDe(f);
  const sectorId = (await dueno(f).mutation(fn.crearSector, { nombre: "Terraza" })) as { id: Id<"salonSectors"> };
  const { ids } = (await dueno(f).mutation(fn.crearMesas, { numeros: [7] })) as { ids: Id<"tables">[] };
  const promo = (await dueno(f).mutation(fn.promoCrear, promoValida(c.milanesa))) as { id: Id<"promos"> };
  const { id: reservaPanelId } = { id: await (async () => { await dueno(f).mutation(rp.crear, RESERVA); return (await todasReservas(f))[0]._id; })() };
  const ta = await pedidoTakeAway(f, "pendiente");
  const { orderId: vi_, platoId } = await pedidoVianda(f, "aceptado");
  const pago = await pagoDe(f, ta);
  return { f, c, sectorId: sectorId.id, mesaId: ids[0], promoId: promo.id, reservaPanelId, ta, vi_, platoId, pago };
}

const E = (name: string, ref: Ref, args: Record<string, unknown>, denied: UserKey[], kind: "query" | "mutation" = "mutation"): Entry => ({ name, kind, ref, args, denied });
const TODOS: UserKey[] = ["mozo", "cocina", "encargado", "desactivado", "sinMembresia"];
const SIN_RESERVAS: UserKey[] = ["mozo", "cocina", "desactivado", "sinMembresia"];

describe("PANEL permisos: toda llamada del panel se rechaza en el servidor sin el permiso", () => {
  it("products.write / settings.manage / users.manage / promos.manage / audit.read: mozo, cocina, encargado, desactivado y sin membresía son rechazados sin cambiar nada", async () => {
    const w = await mundoMatriz();
    const { f, c } = w;
    const q = "query" as const;
    const entries: Entry[] = [
      E("categories.crear", mut("categories:crear"), { nombre: "X" }, TODOS),
      E("categories.actualizar", mut("categories:actualizar"), { categoryId: c.cat, versionVista: 1, nombre: "Y" }, TODOS),
      E("categories.setActiva", mut("categories:setActiva"), { categoryId: c.cat, activa: false }, TODOS),
      E("categories.eliminar", mut("categories:eliminar"), { categoryId: c.cat }, TODOS),
      E("categories.reordenar", mut("categories:reordenar"), { ids: [c.cat] }, TODOS),
      E("products.crear", mut("products:crear"), { categoryId: c.cat, nombre: "P", precio: 100, etiquetas: [], sectores: [] }, TODOS),
      E("products.actualizar", mut("products:actualizar"), { productId: c.agua, versionVista: 1, precio: 1 }, TODOS),
      E("products.setActivo", mut("products:setActivo"), { productId: c.agua, activo: false }, TODOS),
      E("products.eliminar", mut("products:eliminar"), { productId: c.agua }, TODOS),
      E("modifiers.crearGrupo", mut("modifiers:crearGrupo"), { productId: c.agua, nombre: "G", obligatorio: false, minimo: 0, maximo: 1 }, TODOS),
      E("modifiers.crearOpcion", mut("modifiers:crearOpcion"), { groupId: c.punto, nombre: "O", precioAdicional: 0 }, TODOS),
      E("modifiers.actualizarOpcion", mut("modifiers:actualizarOpcion"), { optionId: c.jugosa, versionVista: 1, precioAdicional: 5 }, TODOS),
      E("modifiers.eliminarGrupo", mut("modifiers:eliminarGrupo"), { groupId: c.punto }, TODOS),
      E("aumento.aplicar", fn.aumentoAplicar, { porcentaje: 10, esperado: [] }, TODOS),
      E("aumento.vistaPrevia", fn.aumentoPrevia, { porcentaje: 10 }, TODOS, q),
      E("fotos.generarUrlSubida", mut("fotos:generarUrlSubida"), {}, TODOS),
      E("sectores.asegurar", mut("sectores:asegurar"), {}, TODOS),
      E("salon.crearSector", fn.crearSector, { nombre: "Otro" }, TODOS),
      E("salon.actualizarSector", fn.actualizarSector, { sectorId: w.sectorId, activo: false }, TODOS),
      E("salon.crearMesas", fn.crearMesas, { numeros: [88] }, TODOS),
      E("salon.actualizarMesa", fn.actualizarMesa, { mesaId: w.mesaId, numero: 9, sectorId: null }, TODOS),
      E("salon.setMesaActiva", fn.setMesaActiva, { mesaId: w.mesaId, activa: false }, TODOS),
      E("configuracion.guardarLimites", fn.guardarLimites, { activo: true, roles: [] }, TODOS),
      E("configuracion.limites", fn.limites, {}, TODOS, q),
      E("takeaway.guardarConfiguracion", fn.taGuardarConfig, { horario: [], preparacionMinutos: 20, anticipacionMinutos: 10 }, TODOS),
      E("viandasMenu.guardarConfiguracion", fn.mGuardarConfig, { cierre: "10:00", retiro: { desde: "12:00", hasta: "13:00" } }, TODOS),
      E("viandasMenu.agregarPlato", fn.mAgregar, { fecha: HOY, nombre: "Plato", precio: 1000, cupo: 3, guarniciones: [] }, TODOS),
      E("viandasMenu.editarPlato", fn.mEditar, { platoId: w.platoId, nombre: "Plato", precio: 1000, cupo: 8, guarniciones: [] }, TODOS),
      E("viandasMenu.quitarPlato", fn.mQuitar, { platoId: w.platoId }, TODOS),
      E("viandasMenu.copiarDia", fn.mCopiar, { desde: HOY, hacia: "2026-11-25" }, TODOS),
      E("promos.listar", fn.promoListar, {}, TODOS, q),
      E("promos.crear", fn.promoCrear, promoValida(c.agua), TODOS),
      E("promos.actualizar", fn.promoActualizar, { promoId: w.promoId, ...promoValida(c.agua) }, TODOS),
      E("promos.cambiarEstado", fn.promoEstado, { promoId: w.promoId, estado: "pausada" }, TODOS),
      E("promos.eliminar", fn.promoEliminar, { promoId: w.promoId }, TODOS),
      E("promos.vistaPrevia", fn.promoPrevia, promoValida(c.agua), TODOS, q),
      E("roles.list", fn.rolesList, {}, TODOS, q),
      E("roles.create", fn.rolesCreate, { clave: "extra", nombre: "Extra", permisos: [] }, TODOS),
      E("roles.update", fn.rolesUpdate, { roleId: f.roles.cocina, nombre: "Cocineros" }, TODOS),
      E("staff.list", fn.staffList, {}, TODOS, q),
      E("staff.invite", fn.staffInvite, { email: "nuevo@example.com", roleId: f.roles.mozo }, TODOS),
      E("staff.changeRole", fn.staffChangeRole, { membershipId: f.memberships.mozo, roleId: f.roles.cocina }, TODOS),
      E("staff.deactivate", fn.staffDeactivate, { membershipId: f.memberships.mozo }, TODOS),
      E("staff.reactivate", fn.staffReactivate, { membershipId: f.memberships.desactivado }, TODOS),
      E("staff.setExtraPermissions", fn.staffExtra, { membershipId: f.memberships.mozo, permisos: ["orders.cancel"] }, TODOS),
      E("staff.setSectors", fn.staffSetSectors, { membershipId: f.memberships.cocina, sectores: [c.sectores.cocina] }, TODOS),
      E("staff.sectores", fn.staffSectores, {}, TODOS, q),
      E("audit.list", fn.auditList, { paginationOpts: page }, TODOS, q),
      E("audit.actores", fn.auditActores, {}, TODOS, q),
    ];
    for (const e of entries) {
      for (const who of e.denied.filter((u) => u !== "encargado" || !e.name.startsWith("never"))) {
        await expectRejectedUnchanged(
          f,
          () => (e.kind === "query" ? f.as(who).query(e.ref as ReturnType<typeof qry>, e.args) : f.as(who).mutation(e.ref as ReturnType<typeof mut>, e.args)),
          who === "desactivado" || who === "sinMembresia" ? "NOT_FOUND" : "FORBIDDEN",
          who === "desactivado" || who === "sinMembresia" ? undefined : MSG.noPermission,
        ).catch((err: Error) => {
          err.message = `${e.name} as ${who}: ${err.message}`;
          throw err;
        });
      }
    }
  });

  it("reservations.manage / payments.refund / orders.cancel / orders.prepare: roles sin ese permiso son rechazados", async () => {
    const w = await mundoMatriz();
    const { f } = w;
    const q = "query" as const;
    const entries: Entry[] = [
      E("rp.agenda", rp.agenda, { fecha: HOY }, SIN_RESERVAS, q),
      E("rp.crear", rp.crear, RESERVA, SIN_RESERVAS),
      E("rp.cancelar", rp.cancelar, { reservationId: w.reservaPanelId }, SIN_RESERVAS),
      E("rp.marcarLlegada", rp.marcarLlegada, { reservationId: w.reservaPanelId }, SIN_RESERVAS),
      E("rp.marcarNoPresentada", rp.marcarNoPresentada, { reservationId: w.reservaPanelId }, SIN_RESERVAS),
      E("rp.guardarConfiguracion", rp.guardarConfiguracion, CONFIG, SIN_RESERVAS),
      E("devoluciones.lista", fn.devLista, {}, ["mozo", "cocina", "desactivado", "sinMembresia"], q),
      E("devoluciones.devolver", fn.devolver, { paymentId: w.pago, monto: 100, motivo: "x" }, ["mozo", "cocina", "desactivado", "sinMembresia"]),
      E("devoluciones.resolverRevision", fn.resolver, { paymentId: w.pago, motivo: "x" }, ["mozo", "cocina", "desactivado", "sinMembresia"]),
      E("takeawayPanel.aceptar", fn.taAceptar, { orderId: w.ta }, ["mozo", "cocina", "desactivado", "sinMembresia"]),
      E("takeawayPanel.rechazar", fn.taRechazar, { orderId: w.ta, motivo: "x" }, ["mozo", "cocina", "desactivado", "sinMembresia"]),
      E("takeawayPanel.entregarYCobrar", fn.taEntregar, { orderId: w.ta }, ["mozo", "cocina", "desactivado", "sinMembresia"]),
      E("takeaway.cambiarPausa", fn.taPausa, { pausado: true }, ["mozo", "cocina", "desactivado", "sinMembresia"]),
      E("viandasPanel.cancelar", fn.vCancelar, { orderId: w.vi_, motivo: "x" }, ["mozo", "cocina", "desactivado", "sinMembresia"]),
      E("viandasPanel.entregarYCobrar", fn.vEntregar, { orderId: w.vi_ }, ["mozo", "cocina", "desactivado", "sinMembresia"]),
      E("viandasPanel.marcarListo", fn.vListo, { orderId: w.vi_ }, ["mozo", "desactivado", "sinMembresia"]),
      E("takeawayPanel.cola", fn.takeColaPanel, {}, ["desactivado", "sinMembresia"], q),
      E("viandasPanel.lista", fn.vLista, { fecha: HOY }, ["desactivado", "sinMembresia"], q),
    ];
    for (const e of entries) {
      for (const who of e.denied) {
        await expectRejectedUnchanged(
          f,
          () => (e.kind === "query" ? f.as(who).query(e.ref as ReturnType<typeof qry>, e.args) : f.as(who).mutation(e.ref as ReturnType<typeof mut>, e.args)),
          who === "desactivado" || who === "sinMembresia" ? "NOT_FOUND" : "FORBIDDEN",
          who === "desactivado" || who === "sinMembresia" ? undefined : MSG.noPermission,
        ).catch((err: Error) => {
          err.message = `${e.name} as ${who}: ${err.message}`;
          throw err;
        });
      }
    }
  });

  it("sin sesión (anónimo) toda función del panel responde UNAUTHENTICATED", async () => {
    const w = await mundoMatriz();
    const { f } = w;
    const calls: Array<() => Promise<unknown>> = [
      () => f.t.query(fn.promoListar, {}),
      () => f.t.query(fn.rolesList, {}),
      () => f.t.query(fn.staffList, {}),
      () => f.t.query(fn.auditList, { paginationOpts: page }),
      () => f.t.query(fn.devLista, {}),
      () => f.t.query(fn.contadores, {}),
      () => f.t.mutation(fn.staffInvite, { email: "a@b.co", roleId: f.roles.mozo }),
      () => f.t.mutation(fn.rolesCreate, { clave: "zz", nombre: "Z", permisos: [] }),
      () => f.t.mutation(fn.crearMesas, { numeros: [55] }),
      () => f.t.mutation(fn.devolver, { paymentId: w.pago, monto: 1, motivo: "x" }),
      () => f.t.mutation(fn.aumentoAplicar, { porcentaje: 10, esperado: [] }),
    ];
    for (const call of calls) await expectRejectedUnchanged(f, call, "UNAUTHENTICATED");
  });
});

/* ------------------------------------------------------------------ */
/* 2. Home: contadores                                                  */
/* ------------------------------------------------------------------ */

describe("PANEL home: contadores", () => {
  it("cada rol ve solo los contadores de sus pestañas", async () => {
    const w = await mundoMatriz();
    const { f } = w;
    expect(await f.as("mozo").query(fn.contadores, {})).toEqual({ "/panel/pedidos": expect.any(Number), "/panel/viandas": expect.any(Number) });
    const owner = (await dueno(f).query(fn.contadores, {})) as Record<string, number>;
    expect(Object.keys(owner).sort()).toEqual(["/panel/pagos", "/panel/pedidos", "/panel/reservas", "/panel/viandas"]);
    expect(owner["/panel/reservas"]).toBe(1);
  });

  it("cancelar una reserva baja el contador de Reservas y rechazar un take away baja el de Pedidos", async () => {
    const w = await mundoMatriz();
    const { f } = w;
    const antes = (await dueno(f).query(fn.contadores, {})) as Record<string, number>;
    await dueno(f).mutation(rp.cancelar, { reservationId: w.reservaPanelId });
    await dueno(f).mutation(fn.taRechazar, { orderId: w.ta, motivo: "Sin stock" });
    const despues = (await dueno(f).query(fn.contadores, {})) as Record<string, number>;
    expect(despues["/panel/reservas"]).toBe(antes["/panel/reservas"] - 1);
    expect(despues["/panel/pedidos"]).toBe(antes["/panel/pedidos"] - 1);
  });

  it("un usuario desactivado no puede ni leer los contadores", async () => {
    const { f } = await mundoMatriz();
    await expectError(f.as("desactivado").query(fn.contadores, {}), "NOT_FOUND");
  });
});

/* ------------------------------------------------------------------ */
/* 3. Carta                                                             */
/* ------------------------------------------------------------------ */

describe("PANEL carta: categorías", () => {
  it("crear, renombrar, ocultar, reordenar y borrar una categoría vacía", async () => {
    const f = await setup();
    const a = await categoria(f, "Entradas");
    const b = await categoria(f, "Postres");
    await dueno(f).mutation(carta.categories.actualizar, { categoryId: a, versionVista: 1, nombre: "  Para picar  " });
    await dueno(f).mutation(carta.categories.setActiva, { categoryId: b, activa: false });
    await dueno(f).mutation(carta.categories.reordenar, { ids: [b, a] });
    const lista = await dueno(f).query(carta.categories.listar, {});
    expect(lista.map((c) => [c.nombre, c.activa])).toEqual([["Postres", false], ["Para picar", true]]);
    await dueno(f).mutation(carta.categories.eliminar, { categoryId: a });
    expect((await dueno(f).query(carta.categories.listar, {})).map((c) => c.nombre)).toEqual(["Postres"]);
  });

  it.each([
    ["vacío", ""],
    ["solo espacios", "   \t "],
    ["101 caracteres", "x".repeat(101)],
    ["5000 caracteres", "x".repeat(5000)],
  ])("nombre %s se rechaza y no cambia nada", async (_n, nombre) => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.categories.crear, { nombre }), "INVALID_INPUT");
  });

  it("no se borra una categoría con productos (CONFLICT) y sus productos siguen ahí", async () => {
    const f = await setup();
    const cat = await categoria(f);
    await producto(f, cat);
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.categories.eliminar, { categoryId: cat }), "CONFLICT");
  });

  it("reordenar con ids faltantes, repetidos o ajenos se rechaza", async () => {
    const f = await setup();
    const a = await categoria(f, "A");
    const b = await categoria(f, "B");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.categories.reordenar, { ids: [a] }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.categories.reordenar, { ids: [a, a] }), "INVALID_INPUT");
    await dueno(f).mutation(carta.categories.eliminar, { categoryId: b });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.categories.reordenar, { ids: [a, b] }), "INVALID_INPUT");
  });

  it("dos pestañas: editar con una versión vieja gana la última y avisa que sobrescribió", async () => {
    const f = await setup();
    const cat = await categoria(f);
    await dueno(f).mutation(carta.categories.actualizar, { categoryId: cat, versionVista: 1, nombre: "Uno" });
    const r = await dueno(f).mutation(carta.categories.actualizar, { categoryId: cat, versionVista: 1, nombre: "Dos" });
    expect(r).toEqual({ sobrescribio: true, version: 3 });
  });

  it("doble clic en Guardar: crear dos veces la misma categoría no se cuela como una sola ni rompe el orden", async () => {
    const f = await setup();
    await Promise.all([categoria(f, "Cervezas"), categoria(f, "Cervezas")]);
    const lista = await dueno(f).query(carta.categories.listar, {});
    expect(new Set(lista.map((c) => c.orden)).size).toBe(lista.length);
  });
});

describe("PANEL carta: productos", () => {
  it("crear, editar, activar/desactivar, mover de categoría y borrar un producto sin ventas", async () => {
    const f = await setup();
    const a = await categoria(f, "A");
    const b = await categoria(f, "B");
    const p = await producto(f, a, { nombre: "  Milanesa  ", descripcion: "  rica  ", etiquetas: ["sin TACC", "sin TACC"] });
    const [row] = await dueno(f).query(carta.products.listar, { categoryId: a });
    expect(row).toMatchObject({ nombre: "Milanesa", descripcion: "rica", etiquetas: ["sin TACC"], activo: true });
    await dueno(f).mutation(carta.products.actualizar, { productId: p, versionVista: 1, categoryId: b, precio: 90000 });
    await dueno(f).mutation(carta.products.setActivo, { productId: p, activo: false });
    expect(await dueno(f).query(carta.products.listar, { categoryId: a })).toHaveLength(0);
    expect(await dueno(f).query(carta.products.listar, { categoryId: b })).toMatchObject([{ precio: 90000, activo: false }]);
    await dueno(f).mutation(carta.products.eliminar, { productId: p });
    expect(await dueno(f).query(carta.products.listar, {})).toHaveLength(0);
  });

  it.each([
    ["precio 0", { precio: 0 }],
    ["precio negativo", { precio: -100 }],
    ["precio con centavos decimales", { precio: 1000.5 }],
    ["precio NaN", { precio: Number.NaN }],
    ["precio Infinity", { precio: Number.POSITIVE_INFINITY }],
    ["precio gigante", { precio: 1e15 }],
    ["nombre vacío", { nombre: "" }],
    ["nombre con espacios", { nombre: "    " }],
    ["nombre de 101 caracteres", { nombre: "n".repeat(101) }],
    ["descripción de 5000 caracteres", { descripcion: "d".repeat(5000) }],
    ["etiqueta inventada", { etiquetas: ["gratis"] }],
    ["sector inexistente", { sectores: ["no-existe"] }],
  ])("anti-tontos crear producto: %s se rechaza y no cambia nada", async (_n, extra) => {
    const f = await setup();
    const cat = await categoria(f);
    const args = { categoryId: cat, nombre: "P", precio: 1000, etiquetas: [], sectores: [], ...extra };
    const call = () => dueno(f).mutation(carta.products.crear, args as never);
    if (_n === "sector inexistente") {
      await expectError(call(), "INVALID_INPUT").catch(() => undefined); // an invalid id is rejected by the validator itself
      expect(await dueno(f).query(carta.products.listar, {})).toHaveLength(0);
      return;
    }
    await expectRejectedUnchanged(f, call, "INVALID_INPUT");
  });

  it("editar un precio a 0 o decimal no cambia el producto ni audita", async () => {
    const f = await setup();
    const cat = await categoria(f);
    const p = await producto(f, cat);
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.products.actualizar, { productId: p, versionVista: 1, precio: 0 }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.products.actualizar, { productId: p, versionVista: 1, precio: 99.5 }), "INVALID_INPUT");
  });

  it("cambiar el precio escribe una sola fila de auditoría con antes y después", async () => {
    const f = await setup();
    const cat = await categoria(f);
    const p = await producto(f, cat, { precio: 1000 });
    await dueno(f).mutation(carta.products.actualizar, { productId: p, versionVista: 1, precio: 2000 });
    const rows = (await auditRows(f)).filter((r) => r.accion === "products.priceChange");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ antes: { precio: 1000 }, despues: { precio: 2000 }, userId: f.users.dueno });
  });

  it("nombres de producto repetidos en la misma categoría se permiten pero cada uno conserva su id (no se pisan)", async () => {
    const f = await setup();
    const cat = await categoria(f);
    const a = await producto(f, cat, { nombre: "Flan" });
    const b = await producto(f, cat, { nombre: "Flan" });
    expect(a).not.toBe(b);
    expect(await dueno(f).query(carta.products.listar, { categoryId: cat })).toHaveLength(2);
  });

  it("un producto con ventas se elimina sin perder el historial; se desactiva igual", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const { id } = await dueno(f).mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.flan, opciones: [], cantidad: 1 }] });
    await dueno(f).mutation(carta.products.setActivo, { productId: c.flan, activo: false });
    await dueno(f).mutation(carta.products.eliminar, { productId: c.flan });
    expect((await dueno(f).query(carta.products.listar, {})).map((p) => p.nombre)).not.toContain("Flan");
    expect((await dueno(f).query(pedidos.obtener, { orderId: id })).items.map((i) => i.nombre)).toEqual(["Flan"]);
  });

  it("desactivar o agotar un producto que está en un pedido abierto no toca el pedido existente", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const { id } = await dueno(f).mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.flan, opciones: [], cantidad: 2 }] });
    await dueno(f).mutation(carta.products.setActivo, { productId: c.flan, activo: false });
    await dueno(f).mutation(carta.disponibilidad.marcarAgotado, { productId: c.flan, hastaNuevoAviso: true });
    const o = await dueno(f).query(pedidos.obtener, { orderId: id });
    expect(o.items).toHaveLength(1);
    expect(o.items[0]).toMatchObject({ nombre: "Flan", cantidad: 2 });
  });

  it("reordenar productos con un id ajeno o faltante se rechaza", async () => {
    const f = await setup();
    const cat = await categoria(f);
    const other = await categoria(f, "Otra");
    const a = await producto(f, cat, { nombre: "A" });
    const b = await producto(f, other, { nombre: "B" });
    await producto(f, cat, { nombre: "C" });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.products.reordenar, { categoryId: cat, ids: [a, b] }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.products.reordenar, { categoryId: cat, ids: [a] }), "INVALID_INPUT");
  });

  it("agotado: marcar dos veces es idempotente y marcar disponible lo devuelve", async () => {
    const f = await setup();
    const cat = await categoria(f);
    const p = await producto(f, cat);
    await dueno(f).mutation(carta.disponibilidad.marcarAgotado, { productId: p, hastaNuevoAviso: false });
    await dueno(f).mutation(carta.disponibilidad.marcarAgotado, { productId: p, hastaNuevoAviso: false });
    expect((await dueno(f).query(carta.products.listar, {}))[0].disponible).toBe(false);
    await dueno(f).mutation(carta.disponibilidad.marcarDisponible, { productId: p });
    expect((await dueno(f).query(carta.products.listar, {}))[0].disponible).toBe(true);
  });

  it("una cocina (products.availability) puede agotar pero no editar el precio", async () => {
    const f = await setup();
    const cat = await categoria(f);
    const p = await producto(f, cat);
    await f.as("cocina").mutation(carta.disponibilidad.marcarAgotado, { productId: p, hastaNuevoAviso: true });
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(carta.products.actualizar, { productId: p, versionVista: 1, precio: 1 }), "FORBIDDEN", MSG.noPermission);
  });
});

describe("PANEL carta: variantes y adicionales", () => {
  it("crear grupo, opción, editar el adicional (audita) y borrar grupo con sus opciones", async () => {
    const f = await setup();
    const cat = await categoria(f);
    const p = await producto(f, cat);
    const g = (await dueno(f).mutation(carta.modifiers.crearGrupo, { productId: p, nombre: "Extras", obligatorio: false, minimo: 0, maximo: 2 })).id;
    const o = (await dueno(f).mutation(carta.modifiers.crearOpcion, { groupId: g, nombre: "Queso", precioAdicional: 500 })).id;
    await dueno(f).mutation(carta.modifiers.actualizarOpcion, { optionId: o, versionVista: 1, precioAdicional: 700 });
    expect((await auditRows(f)).filter((r) => r.accion === "modifierOptions.priceChange")).toHaveLength(1);
    await dueno(f).mutation(carta.modifiers.setOpcionActiva, { optionId: o, activa: false });
    await dueno(f).mutation(carta.modifiers.eliminarGrupo, { groupId: g });
    expect(await dueno(f).query(carta.modifiers.listarPorProducto, { productId: p })).toEqual([]);
    expect(await f.t.run((ctx) => ctx.db.query("modifierOptions").collect())).toEqual([]);
  });

  it.each([
    ["mínimo mayor que máximo", { minimo: 3, maximo: 1 }],
    ["máximo 0", { minimo: 0, maximo: 0 }],
    ["mínimo negativo", { minimo: -1, maximo: 2 }],
    ["máximo decimal", { minimo: 0, maximo: 1.5 }],
    ["nombre vacío", { nombre: " " }],
  ])("anti-tontos grupo: %s se rechaza", async (_n, extra) => {
    const f = await setup();
    const p = await producto(f, await categoria(f));
    await expectRejectedUnchanged(
      f,
      () => dueno(f).mutation(carta.modifiers.crearGrupo, { productId: p, nombre: "G", obligatorio: false, minimo: 0, maximo: 1, ...extra }),
      "INVALID_INPUT",
    );
  });

  it.each([
    ["adicional negativo", -1],
    ["adicional decimal", 10.5],
    ["adicional gigante", 1e15],
  ])("anti-tontos opción: %s se rechaza", async (_n, precioAdicional) => {
    const f = await setup();
    const p = await producto(f, await categoria(f));
    const g = (await dueno(f).mutation(carta.modifiers.crearGrupo, { productId: p, nombre: "G", obligatorio: false, minimo: 0, maximo: 1 })).id;
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.modifiers.crearOpcion, { groupId: g, nombre: "O", precioAdicional }), "INVALID_INPUT");
  });

  it("actualizar un grupo a un mínimo mayor que su máximo guardado se rechaza (se valida el valor fusionado)", async () => {
    const f = await setup();
    const p = await producto(f, await categoria(f));
    const g = (await dueno(f).mutation(carta.modifiers.crearGrupo, { productId: p, nombre: "G", obligatorio: false, minimo: 0, maximo: 2 })).id;
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.modifiers.actualizarGrupo, { groupId: g, versionVista: 1, minimo: 5 }), "INVALID_INPUT");
  });

  it("un grupo obligatorio sin opciones activas deja el producto imposible de pedir: el pedido se rechaza con error de dominio", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await dueno(f).mutation(carta.modifiers.setOpcionActiva, { optionId: c.jugosa, activa: false });
    await dueno(f).mutation(carta.modifiers.setOpcionActiva, { optionId: c.cocida, activa: false });
    const err = (await dueno(f)
      .mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.milanesa, opciones: [], cantidad: 1 }] })
      .then(() => undefined, (e: unknown) => e)) as { data?: { code?: string } } | undefined;
    expect(err?.data?.code).toBe("INVALID_INPUT");
  });
});

describe("PANEL carta: aumento masivo", () => {
  async function conPrecios() {
    const f = await setup();
    const cat = await categoria(f);
    const a = await producto(f, cat, { nombre: "A", precio: 100000 });
    const b = await producto(f, cat, { nombre: "B", precio: 200000 });
    return { f, cat, a, b };
  }
  const previa = (f: Fixture, porcentaje: number, categoryId?: Id<"categories">) => dueno(f).query(carta.aumento.vistaPrevia, { porcentaje, categoryId });

  it("vista previa y aplicar dan los mismos números, auditan cada producto y no tocan otras categorías", async () => {
    const { f, cat } = await conPrecios();
    const otra = await categoria(f, "Otra");
    await producto(f, otra, { nombre: "C", precio: 50000 });
    const filas = await previa(f, 12, cat);
    expect(filas.map((x) => x.precioDespues)).toEqual([112000, 224000]);
    const r = await dueno(f).mutation(carta.aumento.aplicar, { porcentaje: 12, categoryId: cat, esperado: filas.map((x) => ({ productId: x.productId, precioAntes: x.precioAntes })) });
    expect(r.cambiados).toBe(2);
    expect((await auditRows(f)).filter((x) => x.accion === "products.priceChange")).toHaveLength(2);
    expect((await dueno(f).query(carta.products.listar, { categoryId: otra }))[0].precio).toBe(50000);
  });

  it.each([
    ["0 %", 0],
    ["-100 %", -100],
    ["1000 %", 1000],
    ["101 %", 101],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["3 decimales", 10.123],
  ])("anti-tontos: un aumento de %s se rechaza y no cambia ningún precio", async (_n, porcentaje) => {
    const { f } = await conPrecios();
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.aumento.aplicar, { porcentaje, esperado: [] }), "INVALID_INPUT");
    await expectError(previa(f, porcentaje), "INVALID_INPUT");
  });

  it("aplicar dos veces con la misma vista previa: la segunda se rechaza (CONFLICT) y el precio no sube dos veces", async () => {
    const { f } = await conPrecios();
    const filas = await previa(f, 10);
    const esperado = filas.map((x) => ({ productId: x.productId, precioAntes: x.precioAntes }));
    await dueno(f).mutation(carta.aumento.aplicar, { porcentaje: 10, esperado });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.aumento.aplicar, { porcentaje: 10, esperado }), "CONFLICT");
    expect((await dueno(f).query(carta.products.listar, {})).map((p) => p.precio)).toEqual([110000, 220000]);
  });

  it("doble clic simultáneo en Aplicar: exactamente un aumento se aplica", async () => {
    const { f } = await conPrecios();
    const filas = await previa(f, 10);
    const esperado = filas.map((x) => ({ productId: x.productId, precioAntes: x.precioAntes }));
    const res = await Promise.allSettled([
      dueno(f).mutation(carta.aumento.aplicar, { porcentaje: 10, esperado }),
      dueno(f).mutation(carta.aumento.aplicar, { porcentaje: 10, esperado }),
    ]);
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await dueno(f).query(carta.products.listar, {})).map((p) => p.precio)).toEqual([110000, 220000]);
  });

  it("-90 % sobre un producto barato que quedaría en 0 rechaza toda la operación", async () => {
    const { f, cat } = await conPrecios();
    await producto(f, cat, { nombre: "Chicle", precio: 1000 });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.aumento.aplicar, { porcentaje: -90, esperado: [] }), "INVALID_INPUT");
  });

  it("aumento sobre una categoría sin productos cambia 0 y no audita", async () => {
    const { f } = await conPrecios();
    const vacia = await categoria(f, "Vacía");
    const r = await dueno(f).mutation(carta.aumento.aplicar, { porcentaje: 10, categoryId: vacia, esperado: [] });
    expect(r.cambiados).toBe(0);
    expect(await auditRows(f)).toHaveLength(0);
  });

  it("el aumento en una categoría que alguien borró mientras tanto se rechaza con NOT_FOUND", async () => {
    const { f } = await conPrecios();
    const vacia = await categoria(f, "Vacía");
    await dueno(f).mutation(carta.categories.eliminar, { categoryId: vacia });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.aumento.aplicar, { porcentaje: 10, categoryId: vacia, esperado: [] }), "NOT_FOUND");
  });
});

describe("PANEL carta: sectores de producción y fotos", () => {
  it("asegurar sectores es idempotente (no duplica) aunque se pulse dos veces", async () => {
    const f = await setup();
    await Promise.all([dueno(f).mutation(carta.sectores.asegurar, {}), dueno(f).mutation(carta.sectores.asegurar, {})]);
    await dueno(f).mutation(carta.sectores.asegurar, {});
    const sectores = await dueno(f).query(carta.sectores.listar, {});
    expect(sectores.map((s) => s.nombre).sort()).toEqual(["barra", "cocina", "parrilla"]);
  });

  it("generarUrlSubida devuelve una URL para quien edita la carta", async () => {
    const f = await setup();
    expect(typeof (await dueno(f).mutation(carta.fotos.generarUrlSubida, {}))).toBe("string");
  });
});

/* ------------------------------------------------------------------ */
/* 4. Salón y QR                                                        */
/* ------------------------------------------------------------------ */

type MesaVista = { _id: Id<"tables">; numero: number; qrId: string; activa: boolean; estado: string; sector: string | null };
const mesas = async (f: Fixture) => (await dueno(f).query(fn.salonMesas, {})) as MesaVista[];

describe("PANEL salón y QR", () => {
  it("crear sector, mesas con sector, renombrar, desactivar mesa y listar", async () => {
    const f = await setup();
    const { id } = (await dueno(f).mutation(fn.crearSector, { nombre: "  Terraza   norte " })) as { id: Id<"salonSectors"> };
    await dueno(f).mutation(fn.crearMesas, { numeros: [1, 2, 3], sectorId: id });
    const todas = await mesas(f);
    expect(todas.map((m) => [m.numero, m.sector, m.estado])).toEqual([[1, "Terraza norte", "libre"], [2, "Terraza norte", "libre"], [3, "Terraza norte", "libre"]]);
    await dueno(f).mutation(fn.setMesaActiva, { mesaId: todas[0]._id, activa: false });
    expect((await mesas(f))[0].activa).toBe(false);
    expect((await auditRows(f)).filter((r) => r.accion === "tables.configure")).toHaveLength(4);
  });

  it.each([
    ["número 0", [0]],
    ["número negativo", [-3]],
    ["número decimal", [1.5]],
    ["número 1000", [1000]],
    ["lista vacía", []],
    ["201 mesas", Array.from({ length: 201 }, (_, i) => (i % 999) + 1)],
    ["número repetido en la misma carga", [4, 4]],
  ])("anti-tontos crearMesas: %s se rechaza y no crea ninguna mesa", async (_n, numeros) => {
    const f = await setup();
    const antes = await f.snapshot();
    await expect(dueno(f).mutation(fn.crearMesas, { numeros })).rejects.toBeDefined();
    expect(await f.snapshot()).toEqual(antes);
  });

  it("mesa duplicada con una existente se rechaza con el mensaje de dominio y las demás de la lista no se crean", async () => {
    const f = await setup();
    await dueno(f).mutation(fn.crearMesas, { numeros: [5] });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.crearMesas, { numeros: [6, 5] }), "CONFLICT", "Ya existe la mesa 5.");
  });

  it("sector con nombre repetido (sin importar mayúsculas o espacios) o muy largo se rechaza", async () => {
    const f = await setup();
    await dueno(f).mutation(fn.crearSector, { nombre: "Salón" });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.crearSector, { nombre: "  sALÓN " }), "CONFLICT", "Ya existe un sector con ese nombre.");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.crearSector, { nombre: "x".repeat(41) }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.crearSector, { nombre: "   " }), "INVALID_INPUT", "Poné un nombre.");
  });

  it("no se puede asignar una mesa a un sector desactivado", async () => {
    const f = await setup();
    const { id } = (await dueno(f).mutation(fn.crearSector, { nombre: "Vereda" })) as { id: Id<"salonSectors"> };
    await dueno(f).mutation(fn.actualizarSector, { sectorId: id, activo: false });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.crearMesas, { numeros: [1], sectorId: id }), "INVALID_INPUT", "Ese sector no está activo.");
  });

  it("renombrar una mesa a un número que ya existe se rechaza; renombrarla a su propio número es válido", async () => {
    const f = await setup();
    const { ids } = (await dueno(f).mutation(fn.crearMesas, { numeros: [1, 2] })) as { ids: Id<"tables">[] };
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.actualizarMesa, { mesaId: ids[0], numero: 2, sectorId: null }), "CONFLICT", "Ya existe la mesa 2.");
    await dueno(f).mutation(fn.actualizarMesa, { mesaId: ids[0], numero: 1, sectorId: null });
  });

  it("no se puede desactivar una mesa con una sesión abierta; después de cerrarla sí", async () => {
    const f = await setup();
    const { ids } = (await dueno(f).mutation(fn.crearMesas, { numeros: [1] })) as { ids: Id<"tables">[] };
    await f.as("mozo").mutation(fn.abrirMesa, { mesaId: ids[0], comensales: 2 });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.setMesaActiva, { mesaId: ids[0], activa: false }), "CONFLICT");
    expect((await mesas(f))[0].estado).toBe("ocupada");
  });

  it("los QR de mesas distintas son únicos, largos e independientes del número; renumerar la mesa no cambia su QR (el QR impreso sigue valiendo)", async () => {
    const f = await setup();
    const { ids } = (await dueno(f).mutation(fn.crearMesas, { numeros: Array.from({ length: 50 }, (_, i) => i + 1) })) as { ids: Id<"tables">[] };
    const antes = await mesas(f);
    expect(new Set(antes.map((m) => m.qrId)).size).toBe(50);
    expect(antes.every((m) => /^[0-9a-f]{32}$/.test(m.qrId))).toBe(true);
    await dueno(f).mutation(fn.actualizarMesa, { mesaId: ids[0], numero: 500, sectorId: null });
    const despues = await mesas(f);
    expect(despues.find((m) => m._id === ids[0])!.qrId).toBe(antes.find((m) => m._id === ids[0])!.qrId);
  });

  it("una mesa desactivada no deja abrir una sesión nueva", async () => {
    const f = await setup();
    const { ids } = (await dueno(f).mutation(fn.crearMesas, { numeros: [1] })) as { ids: Id<"tables">[] };
    await dueno(f).mutation(fn.setMesaActiva, { mesaId: ids[0], activa: false });
    await expect(f.as("mozo").mutation(fn.abrirMesa, { mesaId: ids[0], comensales: 2 })).rejects.toBeDefined();
    expect(await f.t.run((ctx) => ctx.db.query("tableSessions").collect())).toEqual([]);
  });

  it("desactivar un sector con mesas no deja las mesas huérfanas: la lista sigue mostrando su sector", async () => {
    const f = await setup();
    const { id } = (await dueno(f).mutation(fn.crearSector, { nombre: "Patio" })) as { id: Id<"salonSectors"> };
    await dueno(f).mutation(fn.crearMesas, { numeros: [1], sectorId: id });
    await dueno(f).mutation(fn.actualizarSector, { sectorId: id, activo: false });
    expect((await mesas(f))[0].sector).toBe("Patio");
  });
});

/* ------------------------------------------------------------------ */
/* 5. Pedidos take away (+ configuración)                               */
/* ------------------------------------------------------------------ */

describe("PANEL pedidos take away", () => {
  it("flujo feliz: aceptar → (cocina) listo → entregar y cobrar con medio; la cola refleja cada estado", async () => {
    const f = await setup();
    const id = await pedidoTakeAway(f, "pendiente");
    await dueno(f).mutation(fn.taAceptar, { orderId: id });
    expect(((await dueno(f).query(fn.takeColaPanel, {})) as Record<string, unknown[]>).aceptado).toHaveLength(1);
    await f.t.run((ctx) => ctx.db.patch(id, { estado: "listo" }));
    await dueno(f).mutation(fn.taEntregar, { orderId: id, medio: "efectivo" });
    expect((await f.t.run((ctx) => ctx.db.get(id)))!.estado).toBe("entregado");
    expect(await f.t.run((ctx) => ctx.db.query("payments").collect())).toHaveLength(1);
  });

  it("anti-tontos: aceptar dos veces, entregar sin estar listo y rechazar un entregado se rechazan sin cambiar nada", async () => {
    const f = await setup();
    const id = await pedidoTakeAway(f, "pendiente");
    await dueno(f).mutation(fn.taAceptar, { orderId: id });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.taAceptar, { orderId: id }), "INVALID_TRANSITION");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.taEntregar, { orderId: id, medio: "efectivo" }), "INVALID_TRANSITION");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.taRechazar, { orderId: id, motivo: "ya fue" }), "INVALID_TRANSITION");
  });

  it("rechazar exige motivo (vacío, espacios o larguísimo se rechazan) y audita con motivo", async () => {
    const f = await setup();
    const id = await pedidoTakeAway(f, "pendiente");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.taRechazar, { orderId: id, motivo: "   " }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.taRechazar, { orderId: id, motivo: "m".repeat(5000) }), "INVALID_INPUT");
    await dueno(f).mutation(fn.taRechazar, { orderId: id, motivo: "Cocina cerrada" });
    expect((await auditRows(f)).filter((r) => r.accion === "orders.cancel")).toMatchObject([{ motivo: "Cocina cerrada", entidadId: id }]);
  });

  it("un pedido que no es take away (mesa) o un id borrado no se puede aceptar desde el panel", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const { id } = await dueno(f).mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.agua, opciones: [], cantidad: 1 }] });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.taAceptar, { orderId: id }), "INVALID_TRANSITION");
    const ta = await pedidoTakeAway(f, "pendiente");
    await f.t.run((ctx) => ctx.db.delete(ta));
    await expectError(dueno(f).mutation(fn.taAceptar, { orderId: ta }), "NOT_FOUND");
  });

  it("un pedido que espera pago online no se puede aceptar ni rechazar desde el panel (CONFLICT)", async () => {
    const f = await setup();
    const id = await pedidoTakeAway(f, "pendiente", { pago: "online" });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.taAceptar, { orderId: id }), "CONFLICT");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.taRechazar, { orderId: id, motivo: "x" }), "CONFLICT");
  });

  it("pausar take away es idempotente y la configuración queda guardada", async () => {
    const f = await setup();
    await dueno(f).mutation(fn.taPausa, { pausado: true });
    await dueno(f).mutation(fn.taPausa, { pausado: true });
    expect(((await dueno(f).query(fn.taConfig, {})) as { pausado: boolean }).pausado).toBe(true);
    await dueno(f).mutation(fn.taPausa, { pausado: false });
    expect(((await dueno(f).query(fn.taConfig, {})) as { pausado: boolean }).pausado).toBe(false);
  });

  it("configuración: guarda horario, preparación y anticipación sin pisar el resto de la configuración", async () => {
    const f = await setup();
    await dueno(f).mutation(fn.taGuardarConfig, { horario: [{ dia: 1, desde: "12:00", hasta: "23:00" }], preparacionMinutos: 25, anticipacionMinutos: 15 });
    expect(await dueno(f).query(fn.taConfig, {})).toMatchObject({ horario: [{ dia: 1, desde: "12:00", hasta: "23:00" }], preparacionMinutos: 25, anticipacionMinutos: 15 });
  });

  it.each([
    ["día 7", { horario: [{ dia: 7, desde: "10:00", hasta: "12:00" }], preparacionMinutos: 10, anticipacionMinutos: 10 }],
    ["hora 25:00", { horario: [{ dia: 1, desde: "25:00", hasta: "12:00" }], preparacionMinutos: 10, anticipacionMinutos: 10 }],
    ["desde igual a hasta", { horario: [{ dia: 1, desde: "10:00", hasta: "10:00" }], preparacionMinutos: 10, anticipacionMinutos: 10 }],
    ["preparación 0", { horario: [], preparacionMinutos: 0, anticipacionMinutos: 10 }],
    ["preparación negativa", { horario: [], preparacionMinutos: -5, anticipacionMinutos: 10 }],
    ["preparación decimal", { horario: [], preparacionMinutos: 10.5, anticipacionMinutos: 10 }],
    ["anticipación de un millón de minutos", { horario: [], preparacionMinutos: 10, anticipacionMinutos: 1_000_000 }],
  ])("anti-tontos configuración take away: %s se rechaza y no cambia nada", async (_n, args) => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.taGuardarConfig, args), "INVALID_INPUT");
  });

  it("el horario de take away rechaza miles de franjas repetidas (tope) para no reventar el documento de configuración", async () => {
    const f = await setup();
    const horario = Array.from({ length: 5000 }, () => ({ dia: 1, desde: "10:00", hasta: "11:00" }));
    await expect(dueno(f).mutation(fn.taGuardarConfig, { horario, preparacionMinutos: 10, anticipacionMinutos: 10 })).rejects.toMatchObject({
      data: { code: "INVALID_INPUT" },
    });
  });

  it("rechazar un pedido take away ya pagado online devuelve el total por Mercado Pago y queda auditado (S9)", async () => {
    const f = await setup();
    const id = await pedidoTakeAway(f, "pendiente", { pago: "online", aprobado: true });
    const pago = await pagoDe(f, id, { medio: "mercadopago", mpPaymentId: "ORD1" });
    const mp = stubMp();
    await dueno(f).mutation(fn.taRechazar, { orderId: id, motivo: "Sin stock" });
    expect(await refundsDe(f)).toHaveLength(1);
    const [r] = await refundsDe(f);
    expect(r).toMatchObject({ paymentId: pago, monto: 10000, estado: "pending", motivo: "Rechazo del pedido: Sin stock" });
    expect((await pagoDoc(f, pago))!.estado).toBe("approved"); // moves to refunded when Mercado Pago confirms
    await f.t.action(internal.devoluciones.enviar, { recordId: r._id });
    expect(mp.llamadas).toHaveLength(1);
    expect(mp.llamadas[0]).toMatchObject({ method: "POST", idempotencyKey: r.idempotencyKey });
    expect(await refundsDe(f)).toMatchObject([{ estado: "approved", mpRefundId: "REF1" }]);
    expect(await pagoDoc(f, pago)).toMatchObject({ estado: "refunded" });
    expect((await pagoDoc(f, pago))!.revision).toBeUndefined();
    const rows = await auditRows(f);
    expect(rows.map((x) => x.accion).sort()).toEqual(["orders.cancel", "payments.refund"]);
    expect(rows.find((x) => x.accion === "payments.refund")).toMatchObject({
      entidad: "payments",
      entidadId: pago,
      motivo: "Rechazo del pedido: Sin stock",
      despues: { monto: 10000, estadoDevolucion: "pending", medio: "mercadopago" },
    });
  });

  it("rechazar dos veces un pedido take away pagado devuelve una sola vez (la segunda se rechaza)", async () => {
    const f = await setup();
    const id = await pedidoTakeAway(f, "pendiente", { pago: "online", aprobado: true });
    await pagoDe(f, id, { medio: "mercadopago", mpPaymentId: "ORD1" });
    stubMp();
    await dueno(f).mutation(fn.taRechazar, { orderId: id, motivo: "Sin stock" });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.taRechazar, { orderId: id, motivo: "Sin stock" }), "INVALID_TRANSITION");
    expect(await refundsDe(f)).toHaveLength(1);
  });

  it("dos rechazos simultáneos de un pedido take away pagado devuelven una sola vez", async () => {
    const f = await setup();
    const id = await pedidoTakeAway(f, "pendiente", { pago: "online", aprobado: true });
    await pagoDe(f, id, { medio: "mercadopago", mpPaymentId: "ORD1" });
    stubMp();
    const res = await Promise.allSettled([
      dueno(f).mutation(fn.taRechazar, { orderId: id, motivo: "Sin stock" }),
      dueno(f).mutation(fn.taRechazar, { orderId: id, motivo: "Sin stock" }),
    ]);
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await refundsDe(f)).toHaveLength(1);
  });

  it("si Mercado Pago rechaza la devolución del pedido rechazado, el pago queda marcado para revisión en Pagos (no aprobado en silencio)", async () => {
    const f = await setup();
    const id = await pedidoTakeAway(f, "pendiente", { pago: "online", aprobado: true });
    const pago = await pagoDe(f, id, { medio: "mercadopago", mpPaymentId: "ORD1" });
    stubMp(400);
    await dueno(f).mutation(fn.taRechazar, { orderId: id, motivo: "Sin stock" });
    const [r] = await refundsDe(f);
    await f.t.action(internal.devoluciones.enviar, { recordId: r._id });
    expect((await refundsDe(f))[0].estado).toBe("rejected");
    const p = (await pagoDoc(f, pago))!;
    expect(p.estado).toBe("approved");
    expect(p.revision?.motivo).toMatch(/^No se pudo devolver el pago del pedido rechazado/);
    expect((await auditRows(f)).filter((x) => x.accion === "payments.revision")).toHaveLength(1);
    const lista = (await dueno(f).query(fn.devLista, {})) as { _id: string; revision: string | null }[];
    expect(lista.find((x) => x._id === pago)?.revision).toMatch(/No se pudo devolver/);
  });

  it("si Mercado Pago no responde, la devolución sigue pendiente y el pago queda marcado para revisión", async () => {
    const f = await setup();
    const id = await pedidoTakeAway(f, "pendiente", { pago: "online", aprobado: true });
    const pago = await pagoDe(f, id, { medio: "mercadopago", mpPaymentId: "ORD1" });
    stubMp("red");
    await dueno(f).mutation(fn.taRechazar, { orderId: id, motivo: "Sin stock" });
    const [r] = await refundsDe(f);
    await f.t.action(internal.devoluciones.enviar, { recordId: r._id });
    expect((await refundsDe(f))[0]).toMatchObject({ estado: "pending", intentos: 1 });
    expect((await pagoDoc(f, pago))!.revision).toBeDefined();
  });

  it("rechazar un pedido take away sin pago online por Mercado Pago (al retirar, o cobrado en efectivo) no genera devoluciones ni llama a Mercado Pago", async () => {
    const f = await setup();
    const mp = stubMp();
    const alRetirar = await pedidoTakeAway(f, "pendiente");
    await dueno(f).mutation(fn.taRechazar, { orderId: alRetirar, motivo: "Sin stock" });
    const efectivo = await pedidoTakeAway(f, "pendiente", { pago: "online", aprobado: true });
    await pagoDe(f, efectivo, { medio: "efectivo" });
    await dueno(f).mutation(fn.taRechazar, { orderId: efectivo, motivo: "Sin stock" });
    expect(await refundsDe(f)).toEqual([]);
    expect(mp.llamadas).toEqual([]);
    expect((await auditRows(f)).map((x) => x.accion)).toEqual(["orders.cancel", "orders.cancel"]);
  });
});

/* ------------------------------------------------------------------ */
/* 6. Viandas (lista + menú + configuración)                            */
/* ------------------------------------------------------------------ */

const plato = { nombre: "Milanesa", precio: 850000, cupo: 8, guarniciones: ["Puré", "Ensalada"] };

describe("PANEL viandas: menú", () => {
  it("agregar, editar, copiar un día y quitar platos; la semana los muestra", async () => {
    const f = await setup();
    const id = (await dueno(f).mutation(fn.mAgregar, { fecha: HOY, ...plato })) as Id<"viandaPlatos">;
    await dueno(f).mutation(fn.mEditar, { platoId: id, ...plato, nombre: "Milanesa napolitana", cupo: 10 });
    await dueno(f).mutation(fn.mCopiar, { desde: HOY, hacia: "2026-11-20" });
    const semana = (await dueno(f).query(fn.mSemana, { desde: HOY })) as { fecha: string; platos: { nombre: string; cupo: number }[] }[];
    expect(semana).toHaveLength(7);
    expect(semana[0].platos).toMatchObject([{ nombre: "Milanesa napolitana", cupo: 10 }]);
    expect(semana[1].platos).toMatchObject([{ nombre: "Milanesa napolitana", cupo: 10 }]);
    await dueno(f).mutation(fn.mQuitar, { platoId: id });
    expect(((await dueno(f).query(fn.mSemana, { desde: HOY })) as { platos: unknown[] }[])[0].platos).toEqual([]);
  });

  it.each([
    ["precio 0", { precio: 0 }],
    ["precio negativo", { precio: -1 }],
    ["precio decimal", { precio: 10.5 }],
    ["cupo 0", { cupo: 0 }],
    ["cupo decimal", { cupo: 2.5 }],
    ["nombre de 1 letra", { nombre: "x" }],
    ["nombre de 61 letras", { nombre: "n".repeat(61) }],
    ["descripción de 5000 letras", { descripcion: "d".repeat(5000) }],
    ["guarnición de 1 letra", { guarniciones: ["a"] }],
  ])("anti-tontos plato: %s se rechaza y no cambia nada", async (_n, extra) => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.mAgregar, { fecha: HOY, ...plato, ...extra }), "INVALID_INPUT");
  });

  it("anti-tontos: cargar un plato en un día pasado o con una fecha inexistente se rechaza", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.mAgregar, { fecha: "2026-11-18", ...plato }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.mAgregar, { fecha: "2026-02-31", ...plato }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.mAgregar, { fecha: "mañana", ...plato }), "INVALID_INPUT");
  });

  it("no se baja el cupo por debajo de lo reservado ni se quita un plato con pedidos", async () => {
    const f = await setup();
    const { platoId } = await pedidoVianda(f, "aceptado", { cantidad: 3 });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.mEditar, { platoId, ...plato, cupo: 2 }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.mQuitar, { platoId }), "CONFLICT");
  });

  it("copiar un día vacío, o a un día que ya tiene menú, se rechaza", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.mCopiar, { desde: "2026-12-01", hacia: "2026-12-02" }), "CONFLICT");
    await dueno(f).mutation(fn.mAgregar, { fecha: HOY, ...plato });
    await dueno(f).mutation(fn.mAgregar, { fecha: "2026-11-20", ...plato, nombre: "Tarta" });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.mCopiar, { desde: HOY, hacia: "2026-11-20" }), "CONFLICT");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.mCopiar, { desde: HOY, hacia: HOY }), "CONFLICT");
  });

  it("el precio de un plato de vianda tiene tope (un número de 16 dígitos se rechaza)", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.mAgregar, { fecha: HOY, ...plato, precio: 9_000_000_000_000_000 }), "INVALID_INPUT");
  });

  it("el cupo de un plato de vianda tiene tope (un millón de viandas diarias se rechaza)", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.mAgregar, { fecha: HOY, ...plato, cupo: 1_000_000_000 }), "INVALID_INPUT");
  });

  it("dos platos con el mismo nombre el mismo día se rechazan (sin importar mayúsculas ni espacios)", async () => {
    const f = await setup();
    await dueno(f).mutation(fn.mAgregar, { fecha: HOY, ...plato });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.mAgregar, { fecha: HOY, ...plato, precio: 900000 }), "CONFLICT");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.mAgregar, { fecha: HOY, ...plato, nombre: "  milanesa " }), "CONFLICT");
    await dueno(f).mutation(fn.mAgregar, { fecha: "2026-11-20", ...plato });
  });

  it("editar un plato con el nombre de otro plato del día se rechaza; guardarse con su propio nombre sí", async () => {
    const f = await setup();
    await dueno(f).mutation(fn.mAgregar, { fecha: HOY, ...plato });
    const id = (await dueno(f).mutation(fn.mAgregar, { fecha: HOY, ...plato, nombre: "Tarta" })) as Id<"viandaPlatos">;
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.mEditar, { platoId: id, ...plato, nombre: "MILANESA" }), "CONFLICT");
    await dueno(f).mutation(fn.mEditar, { platoId: id, ...plato, nombre: "Tarta", cupo: 9 });
  });

  it("el tope de precio y de cupo se acepta justo en el límite", async () => {
    const f = await setup();
    await dueno(f).mutation(fn.mAgregar, { fecha: HOY, ...plato, precio: 10_000_000_000, cupo: 500 });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.mAgregar, { fecha: HOY, ...plato, nombre: "Otro", cupo: 501 }), "INVALID_INPUT");
  });
});

describe("PANEL viandas: configuración y lista del día", () => {
  beforeEach(() => vi.setSystemTime(ar(`${HOY}T09:00`)));
  const cfg = { cierre: "10:30", retiro: { desde: "12:30", hasta: "13:30" } };

  it("guardar y leer la franja y el cierre", async () => {
    const f = await setup();
    await dueno(f).mutation(fn.mGuardarConfig, cfg);
    expect(await dueno(f).query(fn.mConfig, {})).toEqual(cfg);
  });

  it.each([
    ["fin de retiro antes del inicio", { cierre: "10:00", retiro: { desde: "13:00", hasta: "12:00" } }],
    ["fin igual al inicio", { cierre: "10:00", retiro: { desde: "12:00", hasta: "12:00" } }],
    ["cierre después de que empieza el retiro", { cierre: "12:30", retiro: { desde: "12:00", hasta: "13:00" } }],
    ["hora inexistente", { cierre: "25:00", retiro: { desde: "12:00", hasta: "13:00" } }],
    ["hora vacía", { cierre: "", retiro: { desde: "12:00", hasta: "13:00" } }],
  ])("anti-tontos: %s se rechaza y la configuración no cambia", async (_n, args) => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.mGuardarConfig, args), "INVALID_INPUT");
  });

  it("la lista del día suma los pedidos no cancelados; listo → entregado y cobrado; cancelar libera cupo", async () => {
    const f = await setup();
    const a = await pedidoVianda(f, "aceptado", { cantidad: 2 });
    await dueno(f).mutation(fn.vListo, { orderId: a.orderId });
    await dueno(f).mutation(fn.vEntregar, { orderId: a.orderId, medio: "efectivo" });
    const b = await pedidoVianda(f, "aceptado", { cantidad: 1 });
    await dueno(f).mutation(fn.vCancelar, { orderId: b.orderId, motivo: "Se quedó sin pollo" });
    expect((await f.t.run((ctx) => ctx.db.get(b.platoId)))!.reservados).toBe(0);
    const lista = (await dueno(f).query(fn.vLista, { fecha: HOY })) as { pedidos: unknown[]; totales: { plato: string; cantidad: number }[] };
    expect(lista.pedidos).toHaveLength(2);
    expect(lista.totales).toEqual([{ plato: "Milanesa", cantidad: 2, guarniciones: [] }]);
  });

  it("anti-tontos: cancelar dos veces, cancelar sin motivo, o entregar sin estar listo se rechaza y el cupo no se libera dos veces", async () => {
    const f = await setup();
    const a = await pedidoVianda(f, "aceptado", { cantidad: 2 });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.vCancelar, { orderId: a.orderId, motivo: "  " }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.vEntregar, { orderId: a.orderId, medio: "efectivo" }), "INVALID_TRANSITION");
    await dueno(f).mutation(fn.vCancelar, { orderId: a.orderId, motivo: "Error" });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.vCancelar, { orderId: a.orderId, motivo: "Error" }), "INVALID_TRANSITION");
    expect((await f.t.run((ctx) => ctx.db.get(a.platoId)))!.reservados).toBe(0);
  });

  it("cancelar después de la hora de cierre se rechaza (CONFLICT)", async () => {
    const f = await setup();
    const a = await pedidoVianda(f, "aceptado");
    vi.setSystemTime(ar(`${HOY}T11:30`));
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.vCancelar, { orderId: a.orderId, motivo: "tarde" }), "CONFLICT");
  });

  it("la lista rechaza una fecha inventada", async () => {
    const f = await setup();
    await expect(dueno(f).query(fn.vLista, { fecha: "2026-13-45" })).rejects.toMatchObject({ data: { code: "INVALID_INPUT" } });
  });
});

/* ------------------------------------------------------------------ */
/* 7. Reservas                                                          */
/* ------------------------------------------------------------------ */

describe("PANEL reservas", () => {
  async function listo() {
    const f = await setup();
    await configurar(f);
    return f;
  }
  const crear = (f: Fixture, over: Record<string, unknown> = {}) => f.as("encargado").mutation(rp.crear, { ...RESERVA, ...over });

  it("alta telefónica, marcar llegada, cancelar y no presentada; cada acción queda auditada", async () => {
    const f = await listo();
    const a = (await crear(f)) as { id: Id<"reservations"> };
    const b = (await crear(f, { hora: "21:00", nombre: "Beto Gómez" })) as { id: Id<"reservations"> };
    const c = (await crear(f, { hora: "20:00", nombre: "Carla Díaz" })) as { id: Id<"reservations"> };
    await f.as("encargado").mutation(rp.marcarLlegada, { reservationId: a.id });
    await f.as("encargado").mutation(rp.cancelar, { reservationId: b.id });
    vi.setSystemTime(ar(`${HOY}T20:30`));
    await f.as("encargado").mutation(rp.marcarNoPresentada, { reservationId: c.id });
    expect((await auditRows(f)).map((r) => r.accion).sort()).toEqual(
      ["reservations.arrive", "reservations.cancel", "reservations.create", "reservations.create", "reservations.create", "reservations.noShow"],
    );
  });

  it.each([
    ["0 personas", { personas: 0 }],
    ["personas negativas", { personas: -2 }],
    ["personas decimales", { personas: 2.5 }],
    ["1000 personas", { personas: 1000 }],
    ["nombre vacío", { nombre: "   " }],
    ["teléfono inválido", { telefono: "abc" }],
    ["fecha en el pasado", { fecha: "2026-11-18" }],
    ["fecha inexistente", { fecha: "2026-02-30" }],
    ["hora fuera del horario", { hora: "03:00" }],
    ["hora inventada", { hora: "99:99" }],
    ["observaciones de 5000 caracteres", { observaciones: "o".repeat(5000) }],
  ])("anti-tontos alta de reserva: %s se rechaza y no crea nada", async (_n, over) => {
    const f = await listo();
    await expectRejectedUnchanged(f, () => crear(f, over), "INVALID_INPUT");
    expect(await todasReservas(f)).toHaveLength(0);
  });

  it("sin cupo: la reserva se rechaza con CONFLICT y se ofrecen alternativas; cancelar libera el cupo", async () => {
    const f = await listo();
    const r = (await crear(f, { personas: 30 })) as { id: Id<"reservations"> };
    await expectRejectedUnchanged(f, () => crear(f, { personas: 4, nombre: "Otro", telefono: "11 6666-0000" }), "CONFLICT");
    await f.as("encargado").mutation(rp.cancelar, { reservationId: r.id });
    await crear(f, { personas: 4, nombre: "Otro", telefono: "11 6666-0000" });
  });

  it("reservas que se pisan en la misma noche suman mesas: la 16ª mesa no entra", async () => {
    const f = await listo();
    for (let i = 0; i < 15; i += 1) await crear(f, { personas: 2, nombre: `Cliente ${i}`, telefono: `11 5555-${1000 + i}` });
    await expectRejectedUnchanged(f, () => crear(f, { personas: 2, nombre: "Una más", telefono: "11 5555-9999" }), "CONFLICT");
  });

  it("anti-tontos: confirmar/llegar/no presentada sobre una reserva cancelada, doble cancelación, y no presentada antes de la hora se rechazan", async () => {
    const f = await listo();
    const r = (await crear(f)) as { id: Id<"reservations"> };
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(rp.marcarNoPresentada, { reservationId: r.id }), "CONFLICT");
    await f.as("encargado").mutation(rp.cancelar, { reservationId: r.id });
    for (const accion of [rp.marcarLlegada, rp.cancelar, rp.marcarNoPresentada]) {
      vi.setSystemTime(ar(`${HOY}T20:30`));
      await expectRejectedUnchanged(f, () => f.as("encargado").mutation(accion as typeof rp.marcarLlegada, { reservationId: r.id }), "INVALID_TRANSITION");
    }
  });

  it("doble clic en Llegó: la segunda llamada se rechaza y la llegada se registra una sola vez", async () => {
    const f = await listo();
    const r = (await crear(f)) as { id: Id<"reservations"> };
    const res = await Promise.allSettled([
      f.as("encargado").mutation(rp.marcarLlegada, { reservationId: r.id }),
      f.as("encargado").mutation(rp.marcarLlegada, { reservationId: r.id }),
    ]);
    expect(res.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect((await auditRows(f)).filter((a) => a.accion === "reservations.arrive")).toHaveLength(1);
  });

  it("configuración: guardar y leer; valores absurdos se rechazan sin cambiar nada", async () => {
    const f = await listo();
    const nueva = { ...CONFIG, mesas: 10, toleranciaMin: 30 };
    await f.as("encargado").mutation(rp.guardarConfiguracion, nueva);
    expect(await f.as("encargado").query(rp.configuracion, {})).toEqual(nueva);
    for (const mala of [
      { ...CONFIG, mesas: 0 },
      { ...CONFIG, mesas: -1 },
      { ...CONFIG, personasPorMesa: 0 },
      { ...CONFIG, desde: "22:00", hasta: "20:00" },
      { ...CONFIG, desde: "20:00", hasta: "20:00" },
      { ...CONFIG, toleranciaMin: 0 },
      { ...CONFIG, ventanaDias: 0 },
      { ...CONFIG, ventanaDias: 100000 },
      { ...CONFIG, limitePorTelefono: 0 },
      { ...CONFIG, mesas: 1.5 },
    ]) {
      await expectRejectedUnchanged(f, () => f.as("encargado").mutation(rp.guardarConfiguracion, mala), "INVALID_INPUT");
    }
  });

  it("bajar las mesas de la noche por debajo de lo ya reservado se rechaza (la agenda no queda con más mesas ocupadas que totales)", async () => {
    const f = await listo();
    for (let i = 0; i < 6; i += 1) await crear(f, { personas: 2, nombre: `Cliente ${i}`, telefono: `11 5555-${2000 + i}` });
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(rp.guardarConfiguracion, { ...CONFIG, mesas: 2 }), "CONFLICT");
  });

  it("achicar la ventana horaria con reservas confirmadas fuera del nuevo horario se rechaza", async () => {
    const f = await listo();
    await crear(f, { hora: "21:30" });
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(rp.guardarConfiguracion, { ...CONFIG, desde: "20:00", hasta: "21:00" }), "CONFLICT");
  });

  it("la agenda de una fecha vacía o inválida: vacía devuelve listas vacías, inválida INVALID_INPUT", async () => {
    const f = await listo();
    expect(await f.as("encargado").query(rp.agenda, { fecha: "2026-12-24" })).toMatchObject({ mesasOcupadas: 0, reservas: [] });
    await expect(f.as("encargado").query(rp.agenda, { fecha: "ayer" })).rejects.toMatchObject({ data: { code: "INVALID_INPUT" } });
  });
});

/* ------------------------------------------------------------------ */
/* 8. Promos                                                            */
/* ------------------------------------------------------------------ */

function promoValida(productId: Id<"products">, over: Record<string, unknown> = {}) {
  return {
    nombre: "Martes de IPA",
    tipo: "porcentaje",
    valor: 20,
    alcance: "producto",
    productIds: [productId],
    vigenciaDesde: "2026-11-01",
    vigenciaHasta: "2026-11-30",
    dias: [2],
    horaDesde: "20:00",
    horaHasta: "23:00",
    ...over,
  };
}

describe("PANEL promos", () => {
  it("crear, pausar, reanudar, editar y eliminar; cada paso queda auditado", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const { id } = (await dueno(f).mutation(fn.promoCrear, promoValida(c.flan))) as { id: Id<"promos"> };
    await dueno(f).mutation(fn.promoEstado, { promoId: id, estado: "pausada" });
    await dueno(f).mutation(fn.promoEstado, { promoId: id, estado: "activa" });
    await dueno(f).mutation(fn.promoActualizar, { promoId: id, ...promoValida(c.flan, { valor: 30 }) });
    await dueno(f).mutation(fn.promoEliminar, { promoId: id });
    expect(await dueno(f).query(fn.promoListar, {})).toEqual([]);
    expect((await auditRows(f)).map((r) => r.accion)).toEqual(["promos.create", "promos.pause", "promos.resume", "promos.update", "promos.delete"]);
  });

  it.each([
    ["porcentaje 0", { valor: 0 }],
    ["porcentaje 101", { valor: 101 }],
    ["porcentaje negativo", { valor: -5 }],
    ["porcentaje NaN", { valor: Number.NaN }],
    ["monto 0", { tipo: "monto", valor: 0 }],
    ["monto decimal", { tipo: "monto", valor: 10.5 }],
    ["nombre vacío", { nombre: "  " }],
    ["fin de vigencia antes del inicio", { vigenciaDesde: "2026-11-30", vigenciaHasta: "2026-11-01" }],
    ["fecha inexistente", { vigenciaHasta: "2026-02-31" }],
    ["sin días", { dias: [] }],
    ["día 9", { dias: [9] }],
    ["horario invertido", { horaDesde: "23:00", horaHasta: "20:00" }],
    ["horario de 0 minutos", { horaDesde: "20:00", horaHasta: "20:00" }],
    ["límite de usos 0", { limiteUsos: 0 }],
    ["límite de usos negativo", { limiteUsos: -1 }],
    ["alcance producto sin productos", { productIds: [] }],
  ])("anti-tontos promo: %s se rechaza y no crea nada", async (_n, over) => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.promoCrear, promoValida(c.flan, over)), "INVALID_INPUT");
    expect(await f.t.run((ctx) => ctx.db.query("promos").collect())).toEqual([]);
  });

  it("una promo cuya vigencia ya terminó no nace vencida: CONFLICT", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.promoCrear, promoValida(c.flan, { vigenciaDesde: "2026-01-01", vigenciaHasta: "2026-02-01" })), "CONFLICT");
  });

  it("promos que se pisan se crean con aviso (no bloquean); una promo eliminada ya no existe para editar, pausar ni eliminar", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await dueno(f).mutation(fn.promoCrear, promoValida(c.flan));
    const r = (await dueno(f).mutation(fn.promoCrear, promoValida(c.flan, { valor: 50 }))) as { id: Id<"promos">; avisos: { codigo: string }[] };
    expect(r.avisos.map((a) => a.codigo)).toContain("superpuesta");
    await dueno(f).mutation(fn.promoEliminar, { promoId: r.id });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.promoEliminar, { promoId: r.id }), "NOT_FOUND");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.promoEstado, { promoId: r.id, estado: "pausada" }), "NOT_FOUND");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.promoActualizar, { promoId: r.id, ...promoValida(c.flan) }), "NOT_FOUND");
  });

  it("transiciones inválidas: vencida → activa, borrador inventado y pausar una pausada se rechazan", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const { id } = (await dueno(f).mutation(fn.promoCrear, promoValida(c.flan))) as { id: Id<"promos"> };
    await dueno(f).mutation(fn.promoEstado, { promoId: id, estado: "pausada" });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.promoEstado, { promoId: id, estado: "pausada" }), "INVALID_TRANSITION");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.promoEstado, { promoId: id, estado: "borrador" }), "INVALID_TRANSITION");
    await dueno(f).mutation(fn.promoEstado, { promoId: id, estado: "activa" });
    await dueno(f).mutation(fn.promoEstado, { promoId: id, estado: "vencida" });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.promoEstado, { promoId: id, estado: "activa" }), "INVALID_TRANSITION");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.promoActualizar, { promoId: id, ...promoValida(c.flan) }), "CONFLICT");
  });

  it("la vista previa muestra precios de ejemplo y marca 'gratis' cuando el producto queda en 0", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const prev = (await dueno(f).query(fn.promoPrevia, promoValida(c.flan, { valor: 100 }))) as { ejemplos: { gratis: boolean; precioLista: number }[] };
    expect(prev.ejemplos).toMatchObject([{ gratis: true, precioLista: 300000 }]);
  });

  it("el nombre de una promo tiene tope de largo (5000 caracteres se rechazan)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.promoCrear, promoValida(c.flan, { nombre: "P".repeat(5000) })), "INVALID_INPUT");
  });

  it("el límite de usos de una promo tiene tope (9e15 usos se rechazan)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.promoCrear, promoValida(c.flan, { limiteUsos: 9_000_000_000_000_000 })), "INVALID_INPUT");
  });

  it("no se puede borrar el producto de una promo activa hasta sacarlo de la promo", async () => {
    const f = await setup();
    const cat = await categoria(f);
    const p1 = await producto(f, cat, { nombre: "IPA" });
    const p2 = await producto(f, cat, { nombre: "Stout" });
    const { id } = (await dueno(f).mutation(fn.promoCrear, promoValida(p1 as Id<"products">, { productIds: [p1, p2] }))) as { id: Id<"promos"> };
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.products.eliminar, { productId: p1 }), "CONFLICT");
    await dueno(f).mutation(fn.promoActualizar, { promoId: id, ...promoValida(p2, { productIds: [p2], valor: 25 }) });
    await dueno(f).mutation(carta.products.eliminar, { productId: p1 });
    const [promo] = (await dueno(f).query(fn.promoListar, {})) as { productIds: string[] }[];
    expect(promo.productIds).toEqual([p2]);
  });

  it("un producto de una promo ya eliminada se puede borrar", async () => {
    const f = await setup();
    const cat = await categoria(f);
    const p1 = await producto(f, cat, { nombre: "IPA" });
    const { id } = (await dueno(f).mutation(fn.promoCrear, promoValida(p1 as Id<"products">))) as { id: Id<"promos"> };
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.products.eliminar, { productId: p1 }), "CONFLICT");
    await dueno(f).mutation(fn.promoEliminar, { promoId: id });
    await dueno(f).mutation(carta.products.eliminar, { productId: p1 });
  });

  it("no se puede borrar una categoría de una promo hasta eliminar la promo", async () => {
    const f = await setup();
    const cat = await categoria(f, "Cervezas");
    await producto(f, cat, { nombre: "IPA" });
    const vacia = await categoria(f, "Temporal");
    await dueno(f).mutation(fn.promoCrear, promoValida(undefined as never, { alcance: "categoria", productIds: undefined, categoryIds: [cat, vacia] }));
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.categories.eliminar, { categoryId: vacia }), "CONFLICT");
    const [promo] = (await dueno(f).query(fn.promoListar, {})) as { id: Id<"promos"> }[];
    await dueno(f).mutation(fn.promoEliminar, { promoId: promo.id });
    await dueno(f).mutation(carta.categories.eliminar, { categoryId: vacia });
  });
});

/* ------------------------------------------------------------------ */
/* 9. Descuentos (límites por rol)                                      */
/* ------------------------------------------------------------------ */

describe("PANEL descuentos: límites por rol", () => {
  it("guardar, leer, auditar; una entrada sin topes se descarta", async () => {
    const f = await setup();
    await dueno(f).mutation(fn.guardarLimites, {
      activo: true,
      roles: [{ rol: "mozo", porcentajeMax: 10, montoMax: 500000 }, { rol: "cocina" }],
    });
    const v = (await dueno(f).query(fn.limites, {})) as { activo: boolean; roles: { rol: string; porcentajeMax: number | null }[] };
    expect(v.activo).toBe(true);
    expect(v.roles.find((r) => r.rol === "mozo")).toMatchObject({ porcentajeMax: 10, montoMax: 500000 });
    expect(v.roles.find((r) => r.rol === "cocina")).toMatchObject({ porcentajeMax: null, montoMax: null });
    expect((await auditRows(f)).filter((r) => r.accion === "configuracion.discountLimits")).toHaveLength(1);
  });

  it.each([
    ["porcentaje 0", { rol: "mozo", porcentajeMax: 0 }],
    ["porcentaje 101", { rol: "mozo", porcentajeMax: 101 }],
    ["porcentaje negativo", { rol: "mozo", porcentajeMax: -10 }],
    ["porcentaje NaN", { rol: "mozo", porcentajeMax: Number.NaN }],
    ["monto negativo", { rol: "mozo", montoMax: -1 }],
    ["monto 0", { rol: "mozo", montoMax: 0 }],
    ["monto decimal", { rol: "mozo", montoMax: 10.5 }],
    ["rol inexistente", { rol: "fantasma", porcentajeMax: 5 }],
  ])("anti-tontos límites: %s se rechaza y no cambia nada", async (_n, fila) => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.guardarLimites, { activo: true, roles: [fila] }), "INVALID_INPUT");
  });

  it("el mismo rol dos veces se rechaza", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.guardarLimites, { activo: true, roles: [{ rol: "mozo", porcentajeMax: 5 }, { rol: "mozo", porcentajeMax: 6 }] }), "INVALID_INPUT");
  });

  it("un límite de porcentaje con más de 2 decimales se rechaza; con 2 decimales se acepta", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.guardarLimites, { activo: true, roles: [{ rol: "mozo", porcentajeMax: 5.123456789 }] }), "INVALID_INPUT");
    await dueno(f).mutation(fn.guardarLimites, { activo: true, roles: [{ rol: "mozo", porcentajeMax: 5.25 }] });
  });

  it("las aprobaciones pendientes se leen sin error cuando no hay ninguna", async () => {
    const f = await setup();
    expect(await dueno(f).query(fn.pendientes, {})).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* 10. Pagos y devoluciones                                             */
/* ------------------------------------------------------------------ */

describe("PANEL pagos: devoluciones", () => {
  async function conPago(over: Partial<Doc<"payments">> = {}) {
    const f = await setup();
    const orderId = await pedidoTakeAway(f, "en_preparacion", { pago: "al_retirar" });
    const pagoId = await pagoDe(f, orderId, { monto: 10000, ...over });
    return { f, orderId, pagoId };
  }
  const devolver = (f: Fixture, paymentId: Id<"payments">, monto: number, motivo = "Error de cobro") => dueno(f).mutation(fn.devolver, { paymentId, monto, motivo });

  it("devolución parcial y luego el resto: el pago pasa a partially_refunded y refunded, con una fila de auditoría cada una", async () => {
    const { f, pagoId } = await conPago();
    await devolver(f, pagoId, 4000);
    expect((await pagoDoc(f, pagoId))!.estado).toBe("partially_refunded");
    await devolver(f, pagoId, 6000);
    expect((await pagoDoc(f, pagoId))!.estado).toBe("refunded");
    expect((await auditRows(f)).filter((r) => r.accion === "payments.refund")).toHaveLength(2);
  });

  it("una devolución total de un pedido abierto lo cancela solo", async () => {
    const { f, orderId, pagoId } = await conPago();
    await devolver(f, pagoId, 10000, "Cliente se arrepintió");
    expect((await f.t.run((ctx) => ctx.db.get(orderId)))!.estado).toBe("cancelado");
  });

  it.each([
    ["monto 0", 0],
    ["monto negativo", -100],
    ["monto decimal", 100.5],
    ["monto NaN", Number.NaN],
    ["monto Infinity", Number.POSITIVE_INFINITY],
  ])("anti-tontos: devolver con %s se rechaza y no escribe devoluciones", async (_n, monto) => {
    const { f, pagoId } = await conPago();
    await expectRejectedUnchanged(f, () => devolver(f, pagoId, monto), "INVALID_INPUT");
    expect(await refundsDe(f)).toEqual([]);
  });

  it("devolver más de lo cobrado, o más de lo que queda, se rechaza (CONFLICT) y no cambia nada", async () => {
    const { f, pagoId } = await conPago();
    await expectRejectedUnchanged(f, () => devolver(f, pagoId, 10001), "CONFLICT");
    await devolver(f, pagoId, 7000);
    await expectRejectedUnchanged(f, () => devolver(f, pagoId, 3001), "CONFLICT");
  });

  it("dos devoluciones simultáneas que juntas exceden el cobro: solo una pasa", async () => {
    const { f, pagoId } = await conPago();
    const res = await Promise.allSettled([devolver(f, pagoId, 6000), devolver(f, pagoId, 6000)]);
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await refundsDe(f)).reduce((a, r) => a + r.monto, 0)).toBe(6000);
  });

  it("devolver un pago ya devuelto del todo, o uno que no está aprobado (processing/rejected), se rechaza", async () => {
    const { f, pagoId } = await conPago();
    await devolver(f, pagoId, 10000);
    await expectRejectedUnchanged(f, () => devolver(f, pagoId, 1), "INVALID_TRANSITION");
    const g = await conPago({ estado: "processing" });
    await expectRejectedUnchanged(g.f, () => devolver(g.f, g.pagoId, 1), "INVALID_TRANSITION");
    const h = await conPago({ estado: "rejected" });
    await expectRejectedUnchanged(h.f, () => devolver(h.f, h.pagoId, 1), "INVALID_TRANSITION");
  });

  it("el motivo es obligatorio: vacío, solo espacios o de 5000 caracteres se rechaza", async () => {
    const { f, pagoId } = await conPago();
    for (const motivo of ["", "   ", "m".repeat(5000)]) {
      await expectRejectedUnchanged(f, () => devolver(f, pagoId, 100, motivo), "INVALID_INPUT");
    }
  });

  it("devolver un pago de Mercado Pago sin id de MP se rechaza y no deja una devolución pendiente", async () => {
    const { f, pagoId } = await conPago({ medio: "mercadopago" });
    await expectRejectedUnchanged(f, () => devolver(f, pagoId, 100), "CONFLICT");
  });

  it("resolver una revisión: exige motivo, una sola vez, y baja el contador de Pagos", async () => {
    const { f, pagoId } = await conPago({ revision: { motivo: "Monto distinto", en: 1 } });
    expect(((await dueno(f).query(fn.contadores, {})) as Record<string, number>)["/panel/pagos"]).toBe(1);
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.resolver, { paymentId: pagoId, motivo: " " }), "INVALID_INPUT");
    await dueno(f).mutation(fn.resolver, { paymentId: pagoId, motivo: "Verificado con el banco" });
    expect(((await dueno(f).query(fn.contadores, {})) as Record<string, number>)["/panel/pagos"]).toBe(0);
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.resolver, { paymentId: pagoId, motivo: "otra vez" }), "CONFLICT", "Este pago no está en revisión.");
  });

  it("la lista no expone claves de idempotencia ni referencias externas y no explota con muchos pagos", async () => {
    const { f, orderId } = await conPago();
    for (let i = 0; i < 60; i += 1) await pagoDe(f, orderId, { monto: 100 });
    const lista = (await dueno(f).query(fn.devLista, {})) as Record<string, unknown>[];
    expect(lista.length).toBeLessThanOrEqual(51);
    expect(JSON.stringify(lista)).not.toContain("qa");
  });

  it("devolver un id de pago inexistente responde NOT_FOUND", async () => {
    const { f, pagoId } = await conPago();
    await f.t.run((ctx) => ctx.db.delete(pagoId));
    await expectError(devolver(f, pagoId, 100), "NOT_FOUND");
  });
});

/* ------------------------------------------------------------------ */
/* 11. Roles, usuarios y escalada de privilegios                        */
/* ------------------------------------------------------------------ */

describe("PANEL roles y usuarios", () => {
  it("listar roles y personal; invitar, cambiar rol, desactivar, reactivar y revocar invitación", async () => {
    const f = await setup();
    await dueno(f).mutation(fn.staffInvite, { email: "  Nueva@Example.com ", roleId: f.roles.mozo });
    const lista = (await dueno(f).query(fn.staffList, {})) as { membershipId: Id<"memberships">; email: string | null; estado: string }[];
    const inv = lista.find((m) => m.email === "nueva@example.com")!;
    expect(inv.estado).toBe("invitada");
    await dueno(f).mutation(fn.staffRevoke, { membershipId: inv.membershipId });
    await dueno(f).mutation(fn.staffChangeRole, { membershipId: f.memberships.mozo, roleId: f.roles.cocina });
    await dueno(f).mutation(fn.staffDeactivate, { membershipId: f.memberships.mozo });
    await dueno(f).mutation(fn.staffReactivate, { membershipId: f.memberships.mozo });
    expect((await auditRows(f)).map((r) => r.accion)).toEqual(["staff.invite", "staff.revokeInvitation", "staff.changeRole", "staff.deactivate", "staff.reactivate"]);
  });

  it.each([
    ["email sin arroba", "juan.example.com"],
    ["email vacío", "   "],
    ["email de 300 caracteres", `${"a".repeat(300)}@example.com`],
    ["email con espacios", "ju an@example.com"],
  ])("anti-tontos invitar: %s se rechaza", async (_n, email) => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.staffInvite, { email, roleId: f.roles.mozo }), "INVALID_INPUT");
  });

  it("invitar un email duplicado (también con otra capitalización, o ya miembro) se rechaza con CONFLICT", async () => {
    const f = await setup();
    await dueno(f).mutation(fn.staffInvite, { email: "x@example.com", roleId: f.roles.mozo });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.staffInvite, { email: "X@EXAMPLE.COM", roleId: f.roles.mozo }), "CONFLICT");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.staffInvite, { email: "mozo@example.com", roleId: f.roles.mozo }), "CONFLICT");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.staffInvite, { email: "desactivado@example.com", roleId: f.roles.mozo }), "CONFLICT");
  });

  it("invitar doble clic: solo se crea una invitación", async () => {
    const f = await setup();
    const res = await Promise.allSettled([
      dueno(f).mutation(fn.staffInvite, { email: "dos@example.com", roleId: f.roles.mozo }),
      dueno(f).mutation(fn.staffInvite, { email: "dos@example.com", roleId: f.roles.mozo }),
    ]);
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await f.t.run((ctx) => ctx.db.query("memberships").collect())).filter((m) => m.email === "dos@example.com")).toHaveLength(1);
  });

  it("el único dueño no puede desactivarse ni bajarse de rol (queda al menos un dueño)", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.staffDeactivate, { membershipId: f.memberships.dueno }), "INVALID_TRANSITION", MSG.lastOwner);
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.staffChangeRole, { membershipId: f.memberships.dueno, roleId: f.roles.mozo }), "INVALID_TRANSITION", MSG.lastOwner);
  });

  it("con dos dueños, ninguno puede modificarse a sí mismo (ni desactivarse ni cambiarse el rol)", async () => {
    const f = await setup();
    await f.t.run((ctx) => ctx.db.patch(f.memberships.encargado, { roleId: f.roles.dueno }));
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.staffDeactivate, { membershipId: f.memberships.dueno }), "FORBIDDEN", MSG.self);
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.staffChangeRole, { membershipId: f.memberships.dueno, roleId: f.roles.mozo }), "FORBIDDEN", MSG.self);
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.staffExtra, { membershipId: f.memberships.dueno, permisos: [] }), "FORBIDDEN", MSG.self);
  });

  it("escalada: un gestor (users.manage) no puede darse permisos propios, otorgar los que no tiene, tocar al dueño ni crear un rol más poderoso", async () => {
    const f = await setup();
    await f.t.run((ctx) => ctx.db.patch(f.memberships.cocina, { roleId: f.roles.dueno })); // a second owner, so the last-owner rule does not answer first
    const g = () => f.as("gestor");
    await expectRejectedUnchanged(f, () => g().mutation(fn.staffExtra, { membershipId: f.memberships.gestor, permisos: ["settings.manage"] }), "FORBIDDEN", MSG.self);
    await expectRejectedUnchanged(f, () => g().mutation(fn.staffExtra, { membershipId: f.memberships.mozo, permisos: ["settings.manage"] }), "FORBIDDEN", MSG.grant);
    await expectRejectedUnchanged(f, () => g().mutation(fn.staffChangeRole, { membershipId: f.memberships.mozo, roleId: f.roles.dueno }), "FORBIDDEN", MSG.grant);
    await expectRejectedUnchanged(f, () => g().mutation(fn.staffChangeRole, { membershipId: f.memberships.dueno, roleId: f.roles.mozo }), "FORBIDDEN");
    await expectRejectedUnchanged(f, () => g().mutation(fn.staffDeactivate, { membershipId: f.memberships.dueno }), "FORBIDDEN");
    await expectRejectedUnchanged(f, () => g().mutation(fn.rolesCreate, { clave: "super", nombre: "Super", permisos: ["settings.manage"] }), "FORBIDDEN", MSG.grant);
    await expectRejectedUnchanged(f, () => g().mutation(fn.rolesUpdate, { roleId: f.roles.mozo, permisos: ["settings.manage"] }), "FORBIDDEN", MSG.grant);
    await expectRejectedUnchanged(f, () => g().mutation(fn.rolesUpdate, { roleId: f.roles.dueno, nombre: "Jefe" }), "FORBIDDEN", MSG.systemRole);
    await expectRejectedUnchanged(f, () => g().mutation(fn.staffInvite, { email: "otro@example.com", roleId: f.roles.dueno }), "FORBIDDEN", MSG.grant);
  });

  it("un rol no puede editar sus propios permisos para escalar: el gestor no puede ampliar el rol encargado que él mismo tiene", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => f.as("gestor").mutation(fn.rolesUpdate, { roleId: f.roles.encargado, permisos: ["settings.manage", "products.read"] }), "FORBIDDEN");
  });

  it("el rol dueño es de sistema: ni el propio dueño lo edita; roles: crear, editar, clave inválida y duplicada", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.rolesUpdate, { roleId: f.roles.dueno, permisos: [] }), "FORBIDDEN", MSG.systemRole);
    await dueno(f).mutation(fn.rolesCreate, { clave: "runner", nombre: "Runner", permisos: ["orders.read"] });
    const role = ((await dueno(f).query(fn.rolesList, {})) as { roleId: Id<"roles">; clave: string }[]).find((r) => r.clave === "runner")!;
    await dueno(f).mutation(fn.rolesUpdate, { roleId: role.roleId, nombre: "Runners", permisos: ["orders.read", "orders.prepare"] });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.rolesCreate, { clave: "runner", nombre: "Otro", permisos: [] }), "CONFLICT");
    for (const clave of ["", "A", "con espacio", "Mayus", "x".repeat(40), "1abc"]) {
      await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.rolesCreate, { clave, nombre: "N", permisos: [] }), "INVALID_INPUT");
    }
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.rolesCreate, { clave: "okclave", nombre: "N", permisos: ["poder.total"] }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.rolesUpdate, { roleId: role.roleId }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.rolesUpdate, { roleId: role.roleId, nombre: " " }), "INVALID_INPUT");
  });

  it("un usuario desactivado pierde el acceso al panel de inmediato", async () => {
    const f = await setup();
    await dueno(f).mutation(fn.staffDeactivate, { membershipId: f.memberships.encargado });
    await expectError(f.as("encargado").query(fn.contadores, {}), "NOT_FOUND");
    await expectError(f.as("encargado").query(fn.devLista, {}), "NOT_FOUND");
  });

  it("transiciones inválidas de personal: reactivar un activo, desactivar un desactivado, revocar un activo", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.staffReactivate, { membershipId: f.memberships.mozo }), "INVALID_TRANSITION");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.staffDeactivate, { membershipId: f.memberships.desactivado }), "INVALID_TRANSITION");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.staffRevoke, { membershipId: f.memberships.mozo }), "INVALID_TRANSITION");
  });

  it("asignar sectores de producción a un miembro: sectores inexistentes se rechazan, repetidos colapsan", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await dueno(f).mutation(fn.staffSetSectors, { membershipId: f.memberships.cocina, sectores: [c.sectores.cocina, c.sectores.cocina] });
    expect((await f.t.run((ctx) => ctx.db.get(f.memberships.cocina)))!.sectores).toEqual([c.sectores.cocina]);
    await f.t.run((ctx) => ctx.db.delete(c.sectores.barra));
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.staffSetSectors, { membershipId: f.memberships.cocina, sectores: [c.sectores.barra] }), "NOT_FOUND");
  });

  it("usuario sin rol: un usuario sin membresía entra con ensureUser pero no ve nada del panel", async () => {
    const f = await setup();
    const me = await f.as("sinMembresia").mutation(fn.ensureUser, {});
    expect(me).toBeDefined();
    await expectError(f.as("sinMembresia").query(fn.contadores, {}), "NOT_FOUND");
  });

  it("una invitación solo se activa con email verificado", async () => {
    const f = await setup();
    await dueno(f).mutation(fn.staffInvite, { email: "nuevo@example.com", roleId: f.roles.encargado });
    await f.asIdentity("nuevo", { email: "nuevo@example.com", emailVerified: false, name: "Nuevo" }).mutation(fn.ensureUser, {});
    const ms = await f.t.run((ctx) => ctx.db.query("memberships").collect());
    expect(ms.find((m) => m.email === "nuevo@example.com")?.estado).toBe("invitada");
  });

  it("no se pueden crear dos roles con el mismo nombre visible", async () => {
    const f = await setup();
    await dueno(f).mutation(fn.rolesCreate, { clave: "runner1", nombre: "Runner", permisos: [] });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.rolesCreate, { clave: "runner2", nombre: " runner ", permisos: [] }), "CONFLICT");
  });

  it("no se puede crear un rol con el nombre de un rol de sistema", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.rolesCreate, { clave: "jefe", nombre: "Dueño", permisos: [] }), "CONFLICT");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(fn.rolesCreate, { clave: "jefe", nombre: " DUEÑO ", permisos: [] }), "CONFLICT");
  });
});

/* ------------------------------------------------------------------ */
/* 12. Auditoría                                                        */
/* ------------------------------------------------------------------ */

describe("PANEL auditoría", () => {
  async function conHistoria() {
    const f = await setup();
    const cat = await categoria(f);
    const p = await producto(f, cat, { precio: 1000 });
    await dueno(f).mutation(carta.products.actualizar, { productId: p, versionVista: 1, precio: 2000 });
    vi.setSystemTime(AHORA + 60_000);
    await dueno(f).mutation(fn.staffInvite, { email: "a@example.com", roleId: f.roles.mozo });
    return { f, p };
  }
  const listar = (f: Fixture, args: Record<string, unknown> = {}) => dueno(f).query(fn.auditList, { paginationOpts: page, ...args }) as Promise<{ page: { accion: string; actorNombre: string | null; fecha: number }[]; isDone: boolean }>;

  it("lista lo más nuevo primero con nombre del actor; filtra por acción, entidad, usuario y fechas", async () => {
    const { f } = await conHistoria();
    const todas = await listar(f);
    expect(todas.page.map((r) => r.accion)).toEqual(["staff.invite", "products.priceChange"]);
    expect(todas.page[0].actorNombre).toBe("dueno");
    expect((await listar(f, { accion: "staff.invite" })).page).toHaveLength(1);
    expect((await listar(f, { entidad: "products" })).page).toHaveLength(1);
    expect((await listar(f, { userId: f.users.dueno, accion: "products.priceChange", entidad: "products" })).page).toHaveLength(1);
    expect((await listar(f, { desde: AHORA + 30_000 })).page).toHaveLength(1);
    expect(((await dueno(f).query(fn.auditActores, {})) as unknown[]).length).toBeGreaterThan(0);
  });

  it("filtros sin resultados devuelven una página vacía y terminada, no un error", async () => {
    const { f } = await conHistoria();
    for (const args of [{ accion: "roles.create" }, { userId: f.users.mozo }, { desde: AHORA + 10 * 86_400_000 }, { accion: "staff.invite", entidad: "products" }]) {
      expect(await listar(f, args)).toMatchObject({ page: [], isDone: true });
    }
  });

  it("anti-tontos: desde mayor que hasta, fechas NaN/Infinity se rechazan con INVALID_INPUT", async () => {
    const { f } = await conHistoria();
    await expectError(dueno(f).query(fn.auditList, { paginationOpts: page, desde: 10, hasta: 5 }), "INVALID_INPUT");
    await expectError(dueno(f).query(fn.auditList, { paginationOpts: page, desde: Number.NaN }), "INVALID_INPUT");
    await expectError(dueno(f).query(fn.auditList, { paginationOpts: page, hasta: Number.POSITIVE_INFINITY }), "INVALID_INPUT");
  });

  it("anti-tontos: acción o entidad inventada es rechazada por el validador y no llega a devolver datos", async () => {
    const { f } = await conHistoria();
    await expect(dueno(f).query(fn.auditList, { paginationOpts: page, accion: "todo.borrar" })).rejects.toBeDefined();
    await expect(dueno(f).query(fn.auditList, { paginationOpts: page, entidad: "users2" })).rejects.toBeDefined();
  });

  it("paginación: pedir 2 por página recorre todo sin repetir ni saltear filas", async () => {
    const f = await setup();
    for (let i = 0; i < 5; i += 1) await dueno(f).mutation(fn.staffInvite, { email: `u${i}@example.com`, roleId: f.roles.mozo });
    const vistos: string[] = [];
    let cursor: string | null = null;
    for (let vuelta = 0; vuelta < 10; vuelta += 1) {
      const r = (await dueno(f).query(fn.auditList, { paginationOpts: { numItems: 2, cursor } })) as { page: { id: string }[]; isDone: boolean; continueCursor: string };
      vistos.push(...r.page.map((x) => x.id));
      if (r.isDone) break;
      cursor = r.continueCursor;
    }
    expect(vistos).toHaveLength(5);
    expect(new Set(vistos).size).toBe(5);
  });

  it("no existe función para editar o borrar la auditoría: las filas se conservan tras revocar/desactivar", async () => {
    const f = await setup();
    await dueno(f).mutation(fn.staffInvite, { email: "z@example.com", roleId: f.roles.mozo });
    const inv = ((await dueno(f).query(fn.staffList, {})) as { membershipId: Id<"memberships">; email: string | null }[]).find((m) => m.email === "z@example.com")!;
    await dueno(f).mutation(fn.staffRevoke, { membershipId: inv.membershipId });
    expect((await auditRows(f)).map((r) => r.accion)).toEqual(["staff.invite", "staff.revokeInvitation"]);
  });

  it("las acciones sensibles del panel dejan fila de auditoría: precio, adicional, aumento, salón, reservas, promos, límites, pagos, personal y roles", async () => {
    const w = await mundoMatriz();
    const { f } = w;
    await dueno(f).mutation(fn.guardarLimites, { activo: false, roles: [] });
    await dueno(f).mutation(rp.guardarConfiguracion, { ...CONFIG, mesas: 20 });
    await dueno(f).mutation(fn.devolver, { paymentId: w.pago, monto: 100, motivo: "Prueba" });
    const acciones = new Set((await auditRows(f)).map((r) => r.accion));
    for (const a of ["tables.configure", "salonSectors.configure", "promos.create", "reservations.create", "configuracion.discountLimits", "configuracion.reservas", "payments.refund"]) {
      expect(acciones, a).toContain(a);
    }
  });

  it("guardar la configuración de take away deja fila de auditoría", async () => {
    const f = await setup();
    await dueno(f).mutation(fn.taGuardarConfig, { horario: [{ dia: 1, desde: "12:00", hasta: "23:00" }], preparacionMinutos: 25, anticipacionMinutos: 15 });
    const rows = (await auditRows(f)).filter((r) => r.entidad === "configuracion");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ accion: "configuracion.takeAway", despues: { preparacionMinutos: 25, anticipacionMinutos: 15 } });
  });

  it("pausar take away deja fila de auditoría", async () => {
    const f = await setup();
    await dueno(f).mutation(fn.taPausa, { pausado: true });
    const rows = await auditRows(f);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ accion: "configuracion.takeAwayPausa", antes: { pausado: false }, despues: { pausado: true } });
  });

  it("guardar franja de retiro y cierre de viandas deja fila de auditoría", async () => {
    const f = await setup();
    await dueno(f).mutation(fn.mGuardarConfig, { cierre: "10:30", retiro: { desde: "12:30", hasta: "13:30" } });
    const rows = (await auditRows(f)).filter((r) => r.entidad === "configuracion");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ accion: "configuracion.viandas", antes: { cierre: "11:00" }, despues: { cierre: "10:30", retiro: { desde: "12:30", hasta: "13:30" } } });
  });

  it("cambiar el precio de un plato de vianda deja fila de auditoría (y editar sin cambiar el precio no)", async () => {
    const f = await setup();
    const id = (await dueno(f).mutation(fn.mAgregar, { fecha: HOY, ...plato })) as Id<"viandaPlatos">;
    await dueno(f).mutation(fn.mEditar, { platoId: id, ...plato, cupo: 9 });
    expect(await auditRows(f)).toHaveLength(0);
    await dueno(f).mutation(fn.mEditar, { platoId: id, ...plato, precio: 999999 });
    const rows = await auditRows(f);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ accion: "viandas.priceChange", entidad: "viandaPlatos", antes: { precio: plato.precio }, despues: { precio: 999999 } });
  });

  it("aceptar un pedido take away desde el panel deja una fila de auditoría orders.accept", async () => {
    const f = await setup();
    const id = await pedidoTakeAway(f, "pendiente");
    await dueno(f).mutation(fn.taAceptar, { orderId: id });
    const rows = await auditRows(f);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ accion: "orders.accept", entidad: "orders", entidadId: id, antes: { estado: "pendiente" }, despues: { estado: "aceptado" } });
  });
});
