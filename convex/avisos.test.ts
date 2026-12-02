// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import { expectRejectedUnchanged, setup } from "./_test/access.fixture";

const fn = {
  suscribir: makeFunctionReference<"mutation">("avisos:suscribirPush"),
  desuscribir: makeFunctionReference<"mutation">("avisos:desuscribirPush"),
  preferencias: makeFunctionReference<"query">("avisos:preferencias"),
  guardar: makeFunctionReference<"mutation">("avisos:guardarPreferencias"),
};

const sub = (n: number) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/device-${n}`,
  p256dh: `BPublicKey${n}_-abc`,
  auth: `Auth${n}_-x`,
});

const subsOf = (f: Awaited<ReturnType<typeof setup>>) =>
  f.t.run(async (ctx) =>
    (await ctx.db.query("pushSubscriptions").collect()).map(({ userId, endpoint, p256dh, auth }) => ({
      userId,
      endpoint,
      p256dh,
      auth,
    })),
  );

describe("S6 (RF1): suscribirse y desuscribirse a push", () => {
  it("subscribes the caller's device and is idempotent for the same endpoint", async () => {
    const f = await setup();
    await f.as("mozo").mutation(fn.suscribir, sub(1));
    await f.as("mozo").mutation(fn.suscribir, { ...sub(1), p256dh: "BRotatedKey" });
    expect(await subsOf(f)).toEqual([{ userId: f.users.mozo, ...sub(1), p256dh: "BRotatedKey" }]);
  });

  it("a device that changes hands belongs to the last signed-in user", async () => {
    const f = await setup();
    await f.as("mozo").mutation(fn.suscribir, sub(1));
    await f.as("cocina").mutation(fn.suscribir, sub(1));
    expect(await subsOf(f)).toEqual([{ userId: f.users.cocina, ...sub(1) }]);
  });

  it("any signed-in user can subscribe, also without a membership (customers)", async () => {
    const f = await setup();
    await f.as("sinMembresia").mutation(fn.suscribir, sub(2));
    expect(await subsOf(f)).toEqual([{ userId: f.users.sinMembresia, ...sub(2) }]);
  });

  it("unsubscribes only the caller's own subscription", async () => {
    const f = await setup();
    await f.as("mozo").mutation(fn.suscribir, sub(1));
    await f.as("cocina").mutation(fn.suscribir, sub(2));
    expect(await f.as("mozo").mutation(fn.desuscribir, { endpoint: sub(2).endpoint })).toBe(false);
    expect(await f.as("mozo").mutation(fn.desuscribir, { endpoint: sub(1).endpoint })).toBe(true);
    expect(await subsOf(f)).toEqual([{ userId: f.users.cocina, ...sub(2) }]);
  });

  it("rejects an anonymous caller and changes nothing", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => f.t.mutation(fn.suscribir, sub(1)), "UNAUTHENTICATED");
  });
});

describe("S12 (§6): suscripciones push válidas", () => {
  it.each([
    ["http endpoint", { ...sub(1), endpoint: "http://fcm.googleapis.com/x" }],
    ["not a URL", { ...sub(1), endpoint: "device-1" }],
    ["foreign https host", { ...sub(1), endpoint: "https://evil.example.com/push" }],
    ["internal host", { ...sub(1), endpoint: "https://localhost/push" }],
    ["private IP", { ...sub(1), endpoint: "https://169.254.169.254/latest" }],
    ["lookalike host", { ...sub(1), endpoint: "https://fcm.googleapis.com.evil.com/x" }],
    ["userinfo", { ...sub(1), endpoint: "https://fcm.googleapis.com@evil.com/x" }],
    ["non-443 port", { ...sub(1), endpoint: "https://fcm.googleapis.com:8443/x" }],
    ["empty p256dh", { ...sub(1), p256dh: "" }],
    ["auth not base64url", { ...sub(1), auth: "a b/c" }],
  ])("rejects %s with INVALID_INPUT and changes nothing", async (_name, args) => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(fn.suscribir, args), "INVALID_INPUT");
  });
});

describe("S12 (§6): real push hosts are accepted", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://web.push.apple.com/abc",
    "https://api.push.apple.com/3/device/abc",
    "https://db5.notify.windows.com/?token=abc",
  ])("subscribes %s", async (endpoint) => {
    const f = await setup();
    await f.as("mozo").mutation(fn.suscribir, { ...sub(1), endpoint });
    expect((await subsOf(f)).map((r) => r.endpoint)).toEqual([endpoint]);
  });
});

describe("S5, S13 (§2, §7): preferencia de push, cada usuario sobre las suyas", () => {
  it("defaults to push on", async () => {
    const f = await setup();
    expect(await f.as("mozo").query(fn.preferencias, {})).toEqual({ push: true });
  });

  it("saves the caller's own preferences without touching anyone else's", async () => {
    const f = await setup();
    await f.as("mozo").mutation(fn.guardar, { push: false });
    expect(await f.as("mozo").query(fn.preferencias, {})).toEqual({ push: false });
    expect(await f.as("cocina").query(fn.preferencias, {})).toEqual({ push: true });
    const rows = await f.t.run((ctx) => ctx.db.query("notificationPrefs").collect());
    expect(rows.map((r) => r.userId)).toEqual([f.users.mozo]);
  });

  it("rejects an anonymous caller and changes nothing", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => f.t.mutation(fn.guardar, { push: false }), "UNAUTHENTICATED");
  });
});
