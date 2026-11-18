// @vitest-environment edge-runtime
import { createECDH, randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import webpush from "web-push";
import { setup, type Fixture } from "./_test/access.fixture";
import { cartaDePrueba, ordersOf, pedidos, type Carta } from "./_test/orders.helper";

const setSectors = (f: Fixture, membershipId: Id<"memberships">, sectores: Id<"productionSectors">[]) =>
  f.t.run((ctx) => ctx.db.patch(membershipId, { sectores }));

/** A real browser-shaped subscription (valid P-256 key) so web-push can encrypt. */
function deviceKeys() {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return { p256dh: ecdh.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") };
}

/** Every user gets a push subscription, so each recipient has a channel. */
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
  return { f, c };
}

const crear = (f: Fixture, items: { productId: Id<"products">; opciones: Id<"modifierOptions">[]; cantidad: number }[]) =>
  f.as("mozo").mutation(pedidos.crear, { canal: "mesa", items });
const flan = (c: Carta) => ({ productId: c.flan, opciones: [], cantidad: 1 });
const milanesa = (c: Carta) => ({ productId: c.milanesa, opciones: [c.jugosa], cantidad: 2 });

const deliveries = (f: Fixture) => f.t.run((ctx) => ctx.db.query("notificationDeliveries").collect());
const recipients = async (f: Fixture) => (await deliveries(f)).map((d) => d.userId).sort();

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
  vi.unstubAllGlobals();
});
const stubPushDown = (status: number) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status })),
  );

describe("S4: pedido nuevo → personal de los sectores de sus ítems", () => {
  it("a barra-only order reaches barra and unassigned preparers, not cocina, mozos or deactivated staff", async () => {
    const { f, c } = await bar();
    await crear(f, [flan(c)]);
    expect(await recipients(f)).toEqual([f.users.dueno, f.users.gestor, f.users.encargado].sort());
  });

  it("a mixed order reaches both sectors, once each", async () => {
    const { f, c } = await bar();
    await crear(f, [milanesa(c), flan(c), flan(c)]);
    expect(await recipients(f)).toEqual(
      [f.users.dueno, f.users.gestor, f.users.encargado, f.users.cocina].sort(),
    );
  });

  it("an item without sectors routes to barra (cocina-y-barra L4), so barra is notified", async () => {
    const { f, c } = await bar();
    await crear(f, [{ productId: c.agua, opciones: [], cantidad: 1 }]);
    expect(await recipients(f)).toContain(f.users.encargado);
    expect(await recipients(f)).not.toContain(f.users.cocina);
  });

  it("adding items to an open order is not a new order: no aviso", async () => {
    const { f, c } = await bar();
    const { id } = await crear(f, [flan(c)]);
    const before = await deliveries(f);
    await f.as("mozo").mutation(pedidos.agregarItems, { orderId: id, items: [milanesa(c)] });
    expect(await deliveries(f)).toEqual(before);
  });
});

describe("S8, S11 (R2, R5): one aviso per recipient, text without amounts or diners' data", () => {
  it("the aviso names the channel and item count, links to /cocina and keys on the order", async () => {
    const { f, c } = await bar();
    const { id } = await crear(f, [milanesa(c), flan(c)]);
    const [d] = await deliveries(f);
    expect(d).toMatchObject({
      clave: `pedido.nuevo:${id}`,
      titulo: "Pedido nuevo",
      cuerpo: "Mesa · 2 ítems",
      url: "/cocina",
    });
  });

  it("a single item reads in singular", async () => {
    const { f, c } = await bar();
    await crear(f, [flan(c)]);
    expect((await deliveries(f))[0].cuerpo).toBe("Mesa · 1 ítem");
  });
});

describe("S10 (R4, §11): un fallo de envío nunca revierte el pedido", () => {
  it("with the push service down the order stays and the avisos end fallido after the retries", async () => {
    const { f, c } = await bar();
    stubPushDown(500);
    const { id } = await crear(f, [flan(c)]);
    await f.t.finishAllScheduledFunctions(() => vi.runAllTimers());
    const { orders } = await ordersOf(f);
    expect(orders.map((o) => [o._id, o.estado])).toEqual([[id, "pendiente"]]);
    expect(new Set((await deliveries(f)).map((d) => d.estado))).toEqual(new Set(["fallido"]));
  });
});
