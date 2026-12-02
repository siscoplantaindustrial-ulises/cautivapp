// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import type { Id } from "./_generated/dataModel";
import { reservarPago } from "./_lib/pagosMesa";
import { expectError, MSG as ACCESS_MSG, setup, type Fixture } from "./_test/access.fixture";
import { cartaDePrueba } from "./_test/orders.helper";

/**
 * pago-en-mesa T3 (S10 S11, R8 R9, ADR-010): manual table payments (efectivo / transferencia) at
 * session level, idempotent by a client key, and their annulment by encargado / dueño with motivo.
 */

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);
type Cuenta = { consumo: number; descuentos: number; pagado: number; enProceso: number; saldo: number };
type Division = { partes: number; pagadas: number; enCurso: number; faltan: number };
type Estado = { saldo: number; disponible: number; reservado: number; enProceso: number; pagada: boolean; division: Division | null };
type Cobro = { pagoId: Id<"payments">; monto: number; propina: number; total: number };
type Anulacion = { pagoId: Id<"payments">; yaAnulado: boolean };

const api = {
  crearMesas: mut<{ ids: Id<"tables">[] }>("salon:crearMesas"),
  abrir: mut<{ sessionId: Id<"tableSessions"> }>("mesas:abrir"),
  cerrar: mut("mesas:cerrar"),
  enviar: mut<{ id: Id<"orders"> }>("comandas:enviar"),
  cobrarViejo: mut<{ pagos: number; total: number }>("comandas:cobrar"),
  cobrar: mut<Cobro>("pagosMesa:cobrarManual"),
  anular: mut<Anulacion>("pagosMesa:anular"),
  estadoDeMesa: qry<Estado | null>("pagosMesa:estadoDeMesa"),
  cuentaMozo: qry<Cuenta | null>("comandas:cuenta"),
};

const MSG = {
  sinSaldo: "La mesa no tiene saldo para cobrar.",
  enProceso: "La mesa tiene un pago en proceso: esperá a que se resuelva antes de cobrar.",
  superaSaldo: (d: string) => `El monto no puede superar el saldo disponible (${d}).`,
  monto: "El monto tiene que ser mayor a cero.",
  propinaMax: "La propina no puede superar el 100 % del monto.",
  propinaNegativa: "La propina no puede ser negativa.",
  clave: "La clave de pago no es válida.",
  sinDivision: "La mesa no está dividida en partes.",
  motivo: "Indicá el motivo de la anulación.",
  motivoMax: "El motivo no puede superar los 500 caracteres.",
  mp: "Un pago de Mercado Pago no se anula: se devuelve.",
  noManual: "Solo se pueden anular cobros manuales de una mesa.",
  estado: "Ese cobro ya no se puede anular.",
  sinSesion: "La mesa no está abierta.",
} as const;

let n = 0;
const enviar = async (f: Fixture, mesaId: Id<"tables">, items: Args[]) =>
  (await f.as("mozo").mutation(api.enviar, { mesaId, clave: `pmm-${String(++n).padStart(6, "0")}-abcdefgh`, items })).id;
const clave = () => `cobro-${String(++n).padStart(8, "0")}-abcdefgh`;

/** Milanesa jugosa 8.500 + Agua 1.500 = $ 10.000 (1.000.000 centavos). */
async function mesaDe10000() {
  const f = await setup();
  const c = await cartaDePrueba(f);
  const { ids } = await f.as("dueno").mutation(api.crearMesas, { numeros: [3, 5] });
  const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: ids[0], comensales: 30 });
  // The owner can be notified (a push subscription), so an annulment leaves a visible aviso.
  await f.t.run((ctx) => ctx.db.insert("pushSubscriptions", { userId: f.users.dueno, endpoint: "https://fcm.googleapis.com/fcm/send/1", p256dh: "k", auth: "a", creadoEn: 0 }));
  const orden = await enviar(f, ids[0], [
    { productId: c.milanesa, opciones: [c.jugosa], cantidad: 1 },
    { productId: c.agua, opciones: [], cantidad: 1 },
  ]);
  return { f, c, mesa3: ids[0], mesa5: ids[1], sessionId, orden };
}
type S = Awaited<ReturnType<typeof mesaDe10000>>;

const cobrar = (s: S, a: Args, quien: "mozo" | "encargado" | "dueno" | "cocina" = "mozo") =>
  s.f.as(quien).mutation(api.cobrar, { mesaId: s.mesa3, medio: "efectivo", clave: clave(), forma: "todo", ...a });
const anular = (s: S, pagoId: Id<"payments">, motivo: string, quien: "mozo" | "encargado" | "dueno" = "encargado") =>
  s.f.as(quien).mutation(api.anular, { pagoId, motivo });
const estado = async (s: S) => (await s.f.as("mozo").query(api.estadoDeMesa, { mesaId: s.mesa3 }))!;
const cuenta = async (s: S) => (await s.f.as("mozo").query(api.cuentaMozo, { mesaId: s.mesa3 }))!;
const identidad = (b: Cuenta) => expect(b.consumo - b.descuentos).toBe(b.pagado + b.enProceso + b.saldo);
/** The waiter's table is split through the session (the diner's `dividir` needs an access token). */
const dividida = (s: S, partes: number) => s.f.t.run((ctx) => ctx.db.patch(s.sessionId, { division: { partes, pagadas: 0 } }));

const pagosDe = (f: Fixture) => f.t.run((ctx) => ctx.db.query("payments").collect());
const auditDe = (f: Fixture, accion: string) => f.t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).filter((r) => r.accion === accion));
const avisosDe = (f: Fixture, prefijo: string) =>
  f.t.run(async (ctx) => (await ctx.db.query("notificationDeliveries").collect()).filter((a) => a.clave.startsWith(prefijo)));
const persistido = (f: Fixture) =>
  f.t.run(async (ctx) => ({
    holds: await ctx.db.query("balanceHolds").collect(),
    pagos: await ctx.db.query("payments").collect(),
    sesiones: await ctx.db.query("tableSessions").collect(),
    audit: await ctx.db.query("auditLog").collect(),
    avisos: await ctx.db.query("notificationDeliveries").collect(),
  }));
async function rechazado(f: Fixture, call: () => Promise<unknown>, code: string, message?: string) {
  const antes = await persistido(f);
  await expectError(call(), code, message);
  expect(await persistido(f)).toEqual(antes);
}
/** A Mercado Pago payment of the session, already approved. */
const pagoMp = (s: S, monto: number) =>
  s.f.t.run((ctx) =>
    ctx.db.insert("payments", {
      orderId: s.orden, sessionId: s.sessionId, monto, moneda: "ARS", medio: "mercadopago", estado: "approved",
      idempotencyKey: `mp-${Math.random()}`, creadoEn: 1, actualizadoEn: 1,
    }),
  );

describe("S10: manual cobro of the table", () => {
  it("the whole saldo becomes ONE session payment (anchor order), approved, with registradoPor, audited", async () => {
    const s = await mesaDe10000();
    const r = await cobrar(s, { medio: "transferencia" });
    expect(r).toMatchObject({ monto: 1000000, propina: 0, total: 1000000 });
    const [p] = await pagosDe(s.f);
    expect(p).toMatchObject({
      _id: r.pagoId, orderId: s.orden, sessionId: s.sessionId, monto: 1000000, medio: "transferencia",
      estado: "approved", registradoPor: s.f.users.mozo,
    });
    expect(p.propina).toBeUndefined();
    const filas = await auditDe(s.f, "payments.register");
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ userId: s.f.users.mozo, entidadId: r.pagoId });
    expect(filas[0].despues).toEqual({ orderId: s.orden, sessionId: s.sessionId, medio: "transferencia", monto: 1000000, estado: "approved" });
    const bill = await cuenta(s);
    expect(bill).toMatchObject({ pagado: 1000000, enProceso: 0, saldo: 0 });
    identidad(bill);
    expect(await estado(s)).toMatchObject({ saldo: 0, pagada: true });
  });

  it("Efectivo doble toque → un solo cobro: the same key returns the first result and stores nothing more", async () => {
    const s = await mesaDe10000();
    const k = clave();
    const a = await cobrar(s, { clave: k, forma: "monto", monto: 400000 });
    const antes = await persistido(s.f);
    const b = await cobrar(s, { clave: k, forma: "monto", monto: 400000 });
    expect(b).toEqual(a);
    expect(await persistido(s.f)).toEqual(antes);
    expect(await pagosDe(s.f)).toHaveLength(1);
    expect(await auditDe(s.f, "payments.register")).toHaveLength(1);
    expect((await estado(s)).saldo).toBe(600000);
  });

  it("a double tap of the whole saldo with the same key also returns the first payment (saldo is 0 by then)", async () => {
    const s = await mesaDe10000();
    const k = clave();
    const a = await cobrar(s, { clave: k });
    expect(await cobrar(s, { clave: k })).toEqual(a);
    expect(await pagosDe(s.f)).toHaveLength(1);
  });

  it("a partial amount lowers saldo and 'falta'; the bill keeps its identity", async () => {
    const s = await mesaDe10000();
    await cobrar(s, { forma: "monto", monto: 250000 });
    expect(await estado(s)).toMatchObject({ saldo: 750000, disponible: 750000, pagada: false });
    const bill = await cuenta(s);
    expect(bill).toMatchObject({ pagado: 250000, saldo: 750000 });
    identidad(bill);
    await cobrar(s, { forma: "monto", monto: 750000, medio: "transferencia" });
    expect(await estado(s)).toMatchObject({ saldo: 0, pagada: true });
  });

  it("an equal part advances the counter: 'faltan 2 de 3', then 3.333,34 + 3.333,33 + 3.333,33", async () => {
    const s = await mesaDe10000();
    await dividida(s, 3);
    const montos: number[] = [];
    for (let i = 1; i <= 3; i++) {
      montos.push((await cobrar(s, { forma: "partes" })).monto);
      expect((await estado(s)).division).toEqual({ partes: 3, pagadas: i, enCurso: 0, faltan: 3 - i });
    }
    expect(montos).toEqual([333334, 333333, 333333]);
    expect(await estado(s)).toMatchObject({ saldo: 0, pagada: true });
    const holds = await s.f.t.run((ctx) => ctx.db.query("balanceHolds").collect());
    expect(holds.map((h) => h.estado)).toEqual(["consumida", "consumida", "consumida"]);
  });

  it("forma partes without a split is rejected and leaves everything unchanged", async () => {
    const s = await mesaDe10000();
    await rechazado(s.f, () => cobrar(s, { forma: "partes" }), "INVALID_INPUT", MSG.sinDivision);
  });

  it("the tip is kept apart: it never lowers the saldo and is bounded to 0..100 % of the monto", async () => {
    const s = await mesaDe10000();
    const r = await cobrar(s, { forma: "monto", monto: 400000, propina: 40000 });
    expect(r).toMatchObject({ monto: 400000, propina: 40000, total: 440000 });
    expect((await pagosDe(s.f))[0]).toMatchObject({ monto: 400000, propina: 40000 });
    expect((await estado(s)).saldo).toBe(600000);
    expect((await auditDe(s.f, "payments.register"))[0].despues).toMatchObject({ monto: 400000, propina: 40000 });
    await rechazado(s.f, () => cobrar(s, { forma: "monto", monto: 100000, propina: 100001 }), "INVALID_INPUT", MSG.propinaMax);
    await rechazado(s.f, () => cobrar(s, { forma: "monto", monto: 100000, propina: -1 }), "INVALID_INPUT", MSG.propinaNegativa);
    expect((await cobrar(s, { forma: "monto", monto: 100000, propina: 100000 })).total).toBe(200000);
  });

  it("R9: more than the saldo disponible is rejected, with an active Mercado Pago hold counting", async () => {
    const s = await mesaDe10000();
    const h = await s.f.t.run((ctx) => reservarPago(ctx, { sessionId: s.sessionId, forma: "monto", monto: 400000, venceEn: Date.now() + 60_000 }));
    expect(h.ok).toBe(true);
    await rechazado(s.f, () => cobrar(s, { forma: "monto", monto: 600001 }), "INVALID_INPUT", MSG.superaSaldo("$ 6.000,00"));
    await rechazado(s.f, () => cobrar(s, { forma: "todo" }), "CONFLICT", MSG.enProceso);
    await cobrar(s, { forma: "monto", monto: 600000 });
    expect(await estado(s)).toMatchObject({ saldo: 0, reservado: 400000 });
    await rechazado(s.f, () => cobrar(s, { forma: "monto", monto: 1 }), "CONFLICT", MSG.sinSaldo);
  });

  it("invalid amounts, key, medio and tables are rejected with nothing stored", async () => {
    const s = await mesaDe10000();
    await rechazado(s.f, () => cobrar(s, { forma: "monto", monto: 0 }), "INVALID_INPUT", MSG.monto);
    await rechazado(s.f, () => cobrar(s, { forma: "monto" }), "INVALID_INPUT", MSG.monto);
    await rechazado(s.f, () => cobrar(s, { forma: "monto", monto: 1.5 }), "INVALID_INPUT", MSG.monto);
    await rechazado(s.f, () => cobrar(s, { clave: "corta" }), "INVALID_INPUT", MSG.clave);
    const antes = await persistido(s.f);
    await expect(cobrar(s, { medio: "mercadopago" })).rejects.toBeDefined(); // validator: only efectivo / transferencia
    expect(await persistido(s.f)).toEqual(antes);
    await rechazado(s.f, () => cobrar(s, { mesaId: s.mesa5 }), "CONFLICT", MSG.sinSesion);
    await rechazado(s.f, () => cobrar(s, { mesaId: s.orden }), "NOT_FOUND");
  });

  it("needs payments.register (cocina is FORBIDDEN) and stores nothing", async () => {
    const s = await mesaDe10000();
    await rechazado(s.f, () => cobrar(s, {}, "cocina"), "FORBIDDEN", ACCESS_MSG.noPermission);
  });

  it("does not require an open caja (L4: caja-diaria is paused)", async () => {
    const s = await mesaDe10000();
    await cobrar(s, {});
    expect((await estado(s)).pagada).toBe(true);
  });

  it("comandas:cobrar still collects the whole saldo, now as ONE session payment ({ pagos: 1, total })", async () => {
    const s = await mesaDe10000();
    expect(await s.f.as("mozo").mutation(api.cobrarViejo, { mesaId: s.mesa3, medio: "efectivo" })).toEqual({ pagos: 1, total: 1000000 });
    expect(await pagosDe(s.f)).toMatchObject([{ sessionId: s.sessionId, orderId: s.orden, monto: 1000000 }]);
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.cobrarViejo, { mesaId: s.mesa3, medio: "efectivo" }), "CONFLICT", MSG.sinSaldo);
  });

  it("comandas:cobrar with a key is idempotent too", async () => {
    const s = await mesaDe10000();
    const k = clave();
    const a = await s.f.as("mozo").mutation(api.cobrarViejo, { mesaId: s.mesa3, medio: "efectivo", clave: k });
    expect(await s.f.as("mozo").mutation(api.cobrarViejo, { mesaId: s.mesa3, medio: "efectivo", clave: k })).toEqual(a);
    expect(await pagosDe(s.f)).toHaveLength(1);
  });
});

describe("S11: annulment of a manual payment", () => {
  it("the encargado annuls with a motivo: the payment leaves the saldo, audited with motivo, the owner is notified", async () => {
    const s = await mesaDe10000();
    const { pagoId } = await cobrar(s, { forma: "monto", monto: 400000, propina: 20000 });
    expect(await anular(s, pagoId, "  Cargué el monto equivocado  ")).toEqual({ pagoId, yaAnulado: false });
    const [p] = await pagosDe(s.f);
    expect(p).toMatchObject({ estado: "annulled", anuladoPor: s.f.users.encargado, motivoAnulacion: "Cargué el monto equivocado", monto: 400000 });
    expect(typeof p.anuladoEn).toBe("number");
    expect(await estado(s)).toMatchObject({ saldo: 1000000, pagada: false });
    const bill = await cuenta(s);
    expect(bill).toMatchObject({ pagado: 0, enProceso: 0, saldo: 1000000 });
    identidad(bill);
    const [fila] = await auditDe(s.f, "payments.void");
    expect(fila).toMatchObject({ userId: s.f.users.encargado, entidadId: pagoId, entidad: "payments", motivo: "Cargué el monto equivocado" });
    expect(fila.antes).toMatchObject({ estado: "approved", monto: 400000, medio: "efectivo" });
    expect(fila.despues).toMatchObject({ estado: "annulled" });
    const avisos = await avisosDe(s.f, "pago.anulado:");
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({ userId: s.f.users.dueno, titulo: "Cobro anulado", cuerpo: "Mesa 3 · Se anuló un cobro manual" });
  });

  it("the dueño can annul too", async () => {
    const s = await mesaDe10000();
    const { pagoId } = await cobrar(s, {});
    await anular(s, pagoId, "Error de carga", "dueno");
    expect((await pagosDe(s.f))[0]).toMatchObject({ estado: "annulled", anuladoPor: s.f.users.dueno });
    expect((await estado(s)).saldo).toBe(1000000);
  });

  it("the mozo cannot annul: FORBIDDEN and nothing changes", async () => {
    const s = await mesaDe10000();
    const { pagoId } = await cobrar(s, {});
    await rechazado(s.f, () => anular(s, pagoId, "Me equivoqué", "mozo"), "FORBIDDEN", ACCESS_MSG.noPermission);
    expect((await pagosDe(s.f))[0].estado).toBe("approved");
  });

  it("the motivo is mandatory: empty, blank and over 500 characters are rejected", async () => {
    const s = await mesaDe10000();
    const { pagoId } = await cobrar(s, {});
    await rechazado(s.f, () => anular(s, pagoId, ""), "INVALID_INPUT", MSG.motivo);
    await rechazado(s.f, () => anular(s, pagoId, "   "), "INVALID_INPUT", MSG.motivo);
    await rechazado(s.f, () => anular(s, pagoId, "x".repeat(501)), "INVALID_INPUT", MSG.motivoMax);
    await anular(s, pagoId, "x".repeat(500));
    expect((await pagosDe(s.f))[0].estado).toBe("annulled");
  });

  it("a Mercado Pago payment is not annulled (refunds stay in devoluciones)", async () => {
    const s = await mesaDe10000();
    const id = await pagoMp(s, 300000);
    await rechazado(s.f, () => anular(s, id, "Quiero anularlo"), "CONFLICT", MSG.mp);
    expect((await estado(s)).saldo).toBe(700000);
  });

  it("a per-order manual payment (not a table payment) is rejected, and so is an unknown id", async () => {
    const s = await mesaDe10000();
    const fila = { orderId: s.orden, monto: 100, moneda: "ARS" as const, medio: "efectivo" as const, estado: "approved" as const, creadoEn: 1, actualizadoEn: 1 };
    const id = await s.f.t.run((ctx) => ctx.db.insert("payments", { ...fila, idempotencyKey: "m-1" }));
    await rechazado(s.f, () => anular(s, id, "Motivo"), "CONFLICT", MSG.noManual);
    const borrado = await s.f.t.run(async (ctx) => {
      const i = await ctx.db.insert("payments", { ...fila, idempotencyKey: "m-2" });
      await ctx.db.delete(i);
      return i;
    });
    await rechazado(s.f, () => anular(s, borrado, "Motivo"), "NOT_FOUND");
  });

  it("a refunded manual payment cannot be annulled", async () => {
    const s = await mesaDe10000();
    const { pagoId } = await cobrar(s, {});
    await s.f.t.run((ctx) => ctx.db.patch(pagoId, { estado: "partially_refunded" }));
    await rechazado(s.f, () => anular(s, pagoId, "Motivo"), "CONFLICT", MSG.estado);
  });

  it("double annul → one: the second call returns yaAnulado and stores/audits nothing more", async () => {
    const s = await mesaDe10000();
    const { pagoId } = await cobrar(s, {});
    await anular(s, pagoId, "Primera");
    const antes = await persistido(s.f);
    expect(await anular(s, pagoId, "Otra vez", "dueno")).toEqual({ pagoId, yaAnulado: true });
    expect(await persistido(s.f)).toEqual(antes);
    expect(await auditDe(s.f, "payments.void")).toHaveLength(1);
    expect((await pagosDe(s.f))[0].motivoAnulacion).toBe("Primera");
  });

  it("annulling a part gives the part back: the counter drops and the part is quoted again", async () => {
    const s = await mesaDe10000();
    await dividida(s, 3);
    const a = await cobrar(s, { forma: "partes" });
    await cobrar(s, { forma: "partes" });
    expect((await estado(s)).division).toMatchObject({ pagadas: 2, faltan: 1 });
    await anular(s, a.pagoId, "Cobré la parte a otra persona");
    expect((await estado(s)).division).toEqual({ partes: 3, pagadas: 1, enCurso: 0, faltan: 2 });
    expect((await estado(s)).saldo).toBe(1000000 - 333333);
    expect((await cobrar(s, { forma: "partes" })).monto).toBe(333334);
  });

  it("annulling a non-part payment leaves the split counter alone", async () => {
    const s = await mesaDe10000();
    await dividida(s, 3);
    await cobrar(s, { forma: "partes" });
    const m = await cobrar(s, { forma: "monto", monto: 100000 });
    await anular(s, m.pagoId, "Motivo");
    expect((await estado(s)).division).toMatchObject({ pagadas: 1 });
  });

  it("a closed session cannot have a payment annulled", async () => {
    const s = await mesaDe10000();
    const { pagoId } = await cobrar(s, {});
    await s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId });
    await rechazado(s.f, () => anular(s, pagoId, "Motivo"), "CONFLICT", MSG.sinSesion);
  });

  it("the financial invariant holds through cobros and annulments (docs/testing.md)", async () => {
    const s = await mesaDe10000();
    const a = await cobrar(s, { forma: "monto", monto: 300000 });
    identidad(await cuenta(s));
    await cobrar(s, { forma: "monto", monto: 200000, medio: "transferencia" });
    identidad(await cuenta(s));
    await anular(s, a.pagoId, "Motivo");
    const bill = await cuenta(s);
    expect(bill).toMatchObject({ pagado: 200000, saldo: 800000 });
    identidad(bill);
    await cobrar(s, { forma: "todo" });
    expect(await estado(s)).toMatchObject({ saldo: 0, pagada: true });
    identidad(await cuenta(s));
  });
});

type CobroLista = { _id: Id<"payments">; medio: string; estado: string; monto: number; propina: number; creadoEn: number; registradoPor: string; anuladoPor?: string; motivoAnulacion?: string };
const cobrosDeMesa = qry<CobroLista[] | null>("pagosMesa:cobrosDeMesa");
const dividirMesa = mut<Division>("pagosMesa:dividirMesa");
const lista = (s: S, quien: "mozo" | "encargado" | "dueno" | "cocina" = "mozo") => s.f.as(quien).query(cobrosDeMesa, { mesaId: s.mesa3 });
const dividirDelMozo = (s: S, partes: number, quien: "mozo" | "cocina" = "mozo") => s.f.as(quien).mutation(dividirMesa, { mesaId: s.mesa3, partes });

describe("T5: the waiter sees the table's manual payments", () => {
  it("lists manual session payments with who registered them, including annulled ones; skips Mercado Pago", async () => {
    const s = await mesaDe10000();
    expect(await lista(s)).toEqual([]);
    const a = await cobrar(s, { forma: "monto", monto: 100000, medio: "transferencia", propina: 5000 });
    const b = await cobrar(s, { forma: "monto", monto: 200000 });
    await pagoMp(s, 1000);
    await anular(s, b.pagoId, "Error de carga", "encargado");
    const r = (await lista(s))!;
    expect(r.map((c) => c._id)).toEqual([a.pagoId, b.pagoId]);
    expect(r[0]).toMatchObject({ medio: "transferencia", estado: "approved", monto: 100000, propina: 5000, registradoPor: "mozo" });
    expect(typeof r[0].creadoEn).toBe("number");
    expect(r[1]).toMatchObject({ medio: "efectivo", estado: "annulled", monto: 200000, propina: 0, anuladoPor: "encargado", motivoAnulacion: "Error de carga" });
  });

  it("needs payments.register (cocina is FORBIDDEN); a table without a session reads null", async () => {
    const s = await mesaDe10000();
    await expectError(lista(s, "cocina"), "FORBIDDEN", ACCESS_MSG.noPermission);
    expect(await s.f.as("mozo").query(cobrosDeMesa, { mesaId: s.mesa5 })).toBeNull();
    expect(await s.f.as("mozo").query(cobrosDeMesa, { mesaId: "nope" })).toBeNull();
  });
});

describe("T5: the waiter fixes the equal split", () => {
  it("fixes and changes the split while nothing is paid; stored like the diner's", async () => {
    const s = await mesaDe10000();
    expect(await dividirDelMozo(s, 3)).toEqual({ partes: 3, pagadas: 0, enCurso: 0, faltan: 3 });
    expect(await dividirDelMozo(s, 4)).toMatchObject({ partes: 4 });
    expect((await estado(s)).division).toEqual({ partes: 4, pagadas: 0, enCurso: 0, faltan: 4 });
    expect(await auditDe(s.f, "payments.register")).toEqual([]);
  });

  it("rejects fewer than 2 or more than 30 participants and leaves the split unchanged", async () => {
    const s = await mesaDe10000();
    await dividirDelMozo(s, 3);
    for (const partes of [1, 31, 2.5]) await rechazado(s.f, () => dividirDelMozo(s, partes), "INVALID_INPUT", "Los participantes tienen que ser entre 2 y 30.");
    expect((await estado(s)).division?.partes).toBe(3);
  });

  it("cannot change once a part is paid", async () => {
    const s = await mesaDe10000();
    await dividirDelMozo(s, 3);
    await cobrar(s, { forma: "partes" });
    await rechazado(s.f, () => dividirDelMozo(s, 5), "CONFLICT", "La mesa ya empezó a pagarse por partes: no se puede cambiar la división.");
    expect((await estado(s)).division).toMatchObject({ partes: 3, pagadas: 1 });
  });

  it("needs payments.register; a table without an open session is a CONFLICT", async () => {
    const s = await mesaDe10000();
    await rechazado(s.f, () => dividirDelMozo(s, 3, "cocina"), "FORBIDDEN", ACCESS_MSG.noPermission);
    await rechazado(s.f, () => s.f.as("mozo").mutation(dividirMesa, { mesaId: s.mesa5, partes: 3 }), "CONFLICT", MSG.sinSesion);
  });
});
