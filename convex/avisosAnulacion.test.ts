// @vitest-environment edge-runtime
import { createECDH, randomBytes } from "node:crypto";
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import webpush from "web-push";
import { setup, type Fixture } from "./_test/access.fixture";
import { cartaDePrueba, itemsOf, pedidos } from "./_test/orders.helper";

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);

const setSectors = (f: Fixture, membershipId: Id<"memberships">, sectores: Id<"productionSectors">[]) =>
  f.t.run((ctx) => ctx.db.patch(membershipId, { sectores }));

function deviceKeys() {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return { p256dh: ecdh.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") };
}

/** Every user has a push subscription; cocina prepares cocina, encargado prepares barra. */
async function bar() {
  const f = await setup();
  const c = await cartaDePrueba(f);
  await f.t.run(async (ctx) => {
    for (const [n, userId] of Object.values(f.users).entries()) {
      await ctx.db.insert("pushSubscriptions", { userId, endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, ...deviceKeys(), creadoEn: 0 });
    }
  });
  await setSectors(f, f.memberships.cocina, [c.sectores.cocina]);
  await setSectors(f, f.memberships.encargado, [c.sectores.barra]);
  const { id } = await f.as("mozo").mutation(pedidos.crear, {
    canal: "mesa",
    items: [
      { productId: c.milanesa, opciones: [c.jugosa], cantidad: 2 },
      { productId: c.flan, opciones: [], cantidad: 1 },
    ],
  });
  const [milanesa, flan] = await itemsOf(f, id);
  return { f, c, milanesa: milanesa._id, flan: flan._id };
}

const avisosAnulacion = (f: Fixture) =>
  f.t.run(async (ctx) => (await ctx.db.query("notificationDeliveries").collect()).filter((d) => d.clave.startsWith("item.anulado:")));
const destinatarios = async (f: Fixture) => (await avisosAnulacion(f)).map((d) => d.userId).sort();
const preparar = (f: Fixture, itemId: Id<"orderItems">, estado: "en_preparacion" | "listo") =>
  f.as("dueno").mutation(pedidos.prepararItem, { itemId, estado });
const anular = (f: Fixture, itemId: Id<"orderItems">, who: "encargado" | "dueno" = "encargado") =>
  f.as(who).mutation(pedidos.anularItem, { itemId, motivo: "Se equivocó de mesa" });

beforeEach(() => {
  const keys = webpush.generateVAPIDKeys();
  vi.stubEnv("VAPID_PUBLIC_KEY", keys.publicKey);
  vi.stubEnv("VAPID_PRIVATE_KEY", keys.privateKey);
  vi.stubEnv("VAPID_SUBJECT", "mailto:avisos@example.com");
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("comandas-mozo S9 R3: anular un ítem ya en preparación avisa a su sector", () => {
  it("voiding a cocina item in preparation notifies cocina's preparers, not barra's", async () => {
    const { f, milanesa } = await bar();
    await preparar(f, milanesa, "en_preparacion");
    await anular(f, milanesa);
    expect(await destinatarios(f)).toEqual([f.users.dueno, f.users.gestor, f.users.cocina].sort());
  });

  it("the aviso names the place and the item, links to /cocina and keys on the item, without amounts", async () => {
    const { f, milanesa } = await bar();
    await preparar(f, milanesa, "en_preparacion");
    await anular(f, milanesa);
    const avisos = await avisosAnulacion(f);
    expect(avisos.length).toBeGreaterThan(0);
    for (const a of avisos) {
      expect(a).toMatchObject({ clave: `item.anulado:${milanesa}`, titulo: "Ítem anulado", cuerpo: "Mesa · 2× Milanesa", url: "/cocina" });
    }
  });

  it("the member who voids it is not notified", async () => {
    const { f, flan } = await bar();
    await preparar(f, flan, "en_preparacion");
    await anular(f, flan, "encargado");
    expect(await destinatarios(f)).toEqual([f.users.dueno, f.users.gestor].sort());
  });

  it("voiding a pending item does not notify: the sector has not started it", async () => {
    const { f, milanesa } = await bar();
    await anular(f, milanesa);
    expect(await avisosAnulacion(f)).toEqual([]);
  });

  it("voiding a ready item does not notify: the sector already finished it", async () => {
    const { f, milanesa } = await bar();
    await preparar(f, milanesa, "en_preparacion");
    await preparar(f, milanesa, "listo");
    await anular(f, milanesa);
    expect(await avisosAnulacion(f)).toEqual([]);
  });

  it("an item sent by the waiter names its table number", async () => {
    const { f, c } = await bar();
    const { ids } = await f.as("dueno").mutation(mut<{ ids: Id<"tables">[] }>("salon:crearMesas"), { numeros: [3] });
    await f.as("mozo").mutation(mut("mesas:abrir"), { mesaId: ids[0], comensales: 2 });
    const { id } = await f.as("mozo").mutation(mut<{ id: Id<"orders"> }>("comandas:enviar"), {
      mesaId: ids[0],
      clave: "envio-0001-abcdefgh",
      items: [{ productId: c.flan, opciones: [], cantidad: 1 }],
    });
    const [flan] = await itemsOf(f, id);
    await preparar(f, flan._id, "en_preparacion");
    await anular(f, flan._id, "dueno");
    const [aviso] = await avisosAnulacion(f);
    expect(aviso.cuerpo).toBe("Mesa 3 · 1× Flan");
  });
});
