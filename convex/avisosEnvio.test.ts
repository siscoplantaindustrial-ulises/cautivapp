// @vitest-environment edge-runtime
import { createECDH, randomBytes } from "node:crypto";
import webpush from "web-push";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { encolarAviso, type Aviso } from "./_lib/avisos";
import { setup, type Fixture } from "./_test/access.fixture";

const aviso = (clave = "test:1"): Aviso => ({ clave, titulo: "Pedido nuevo", cuerpo: "Mesa 4: 2 ítems", url: "/cocina" });
const PUSH = "https://fcm.googleapis.com/fcm/send/";

type Call = { url: string; init: RequestInit };
let calls: Call[];
/** Fetch stub: each URL prefix answers with the next status of its queue (last one repeats). */
function stubFetch(statuses: Record<string, number[]>) {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const key = Object.keys(statuses).find((k) => url.startsWith(k));
      const queue = key === undefined ? [599] : statuses[key];
      const status = queue.length > 1 ? queue.shift()! : queue[0];
      return new Response(null, { status });
    }),
  );
}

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

/** A real browser-shaped subscription (valid P-256 key) so web-push can encrypt. */
function deviceKeys() {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return {
    p256dh: ecdh.getPublicKey().toString("base64url"),
    auth: randomBytes(16).toString("base64url"),
  };
}

async function subscribe(f: Fixture, userId: Id<"users">, n: number) {
  await f.t.run((ctx) =>
    ctx.db.insert("pushSubscriptions", { userId, endpoint: `${PUSH}${n}`, ...deviceKeys(), creadoEn: 0 }),
  );
}
const prefs = (f: Fixture, userId: Id<"users">, push: boolean) =>
  f.t.run((ctx) => ctx.db.insert("notificationPrefs", { userId, push }));
const enqueue = (f: Fixture, users: Id<"users">[], a = aviso()) =>
  f.t.run((ctx) => encolarAviso(ctx as unknown as MutationCtx, a, users));
const deliveries = (f: Fixture) =>
  f.t.run(async (ctx) =>
    (await ctx.db.query("notificationDeliveries").collect()).map(({ userId, estado, intentos }) => ({
      userId,
      estado,
      intentos,
    })),
  );
const runAll = (f: Fixture) => f.t.finishAllScheduledFunctions(() => vi.runAllTimers());

describe("S5 (RF2): cada evento elige canal según preferencias y suscripciones", () => {
  it("avisa solo con push activado y al menos una suscripción", async () => {
    const f = await setup();
    stubFetch({});
    const { mozo, cocina, encargado, dueno } = f.users;
    await subscribe(f, mozo, 1); // push on by default + subscription → aviso
    // cocina: no subscription → no aviso
    await subscribe(f, encargado, 2);
    await prefs(f, encargado, false); // push off → no aviso
    await subscribe(f, dueno, 3);
    await prefs(f, dueno, true); // explicit on + subscription → aviso
    expect(await enqueue(f, [mozo, cocina, encargado, dueno])).toBe(2);
    expect(await deliveries(f)).toEqual([
      { userId: mozo, estado: "pendiente", intentos: 0 },
      { userId: dueno, estado: "pendiente", intentos: 0 },
    ]);
    expect(calls).toEqual([]); // S9: nothing is sent inside the mutation
  });
});

describe("S8 (R2): un evento no genera dos avisos al mismo destinatario", () => {
  it("a repeated event or a repeated recipient yields one aviso", async () => {
    const f = await setup();
    stubFetch({ [PUSH]: [201] });
    await subscribe(f, f.users.mozo, 1);
    expect(await enqueue(f, [f.users.mozo, f.users.mozo])).toBe(1);
    expect(await enqueue(f, [f.users.mozo])).toBe(0);
    await runAll(f);
    expect(await deliveries(f)).toEqual([{ userId: f.users.mozo, estado: "enviado", intentos: 1 }]);
    expect(calls).toHaveLength(1);
  });
});

describe("S9, S14: envío en action programada, pendiente → enviado", () => {
  it("push is encrypted and signed with VAPID; the payload is not sent in clear", async () => {
    const f = await setup();
    stubFetch({ [PUSH]: [201] });
    await subscribe(f, f.users.mozo, 1);
    await enqueue(f, [f.users.mozo]);
    await runAll(f);
    expect(await deliveries(f)).toEqual([{ userId: f.users.mozo, estado: "enviado", intentos: 1 }]);
    const [{ url, init }] = calls;
    expect(url).toBe(`${PUSH}1`);
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toMatch(/^vapid t=/);
    expect(headers["Content-Encoding"]).toBe("aes128gcm");
    expect(Buffer.from(init.body as Uint8Array).toString("utf8")).not.toContain("Pedido nuevo");
  });

});

describe("S10, S14 (R4, §8, §11): servicio push caído → se reintenta hasta 3 veces", () => {
  it("after the first attempt and 3 retries it is fallido, and nothing else is sent", async () => {
    const f = await setup();
    stubFetch({ [PUSH]: [500] });
    await subscribe(f, f.users.mozo, 1);
    await enqueue(f, [f.users.mozo]);
    await runAll(f);
    expect(await deliveries(f)).toEqual([{ userId: f.users.mozo, estado: "fallido", intentos: 4 }]);
    expect(calls).toHaveLength(4);
  });
});

describe("C3, T5f: endpoints guardados se revalidan al enviar", () => {
  it("a stored subscription with a foreign host is never fetched and is deleted; allowed ones still get the aviso", async () => {
    const f = await setup();
    stubFetch({ [PUSH]: [201], "https://evil.example/": [201] });
    await f.t.run((ctx) =>
      ctx.db.insert("pushSubscriptions", { userId: f.users.mozo, endpoint: "https://evil.example/x", ...deviceKeys(), creadoEn: 0 }),
    );
    await subscribe(f, f.users.mozo, 2);
    await enqueue(f, [f.users.mozo]);
    await runAll(f);
    expect(calls.map((c) => c.url)).toEqual([`${PUSH}2`]);
    const subs = await f.t.run((ctx) => ctx.db.query("pushSubscriptions").collect());
    expect(subs.map((s) => s.endpoint)).toEqual([`${PUSH}2`]);
    expect(await deliveries(f)).toEqual([{ userId: f.users.mozo, estado: "enviado", intentos: 1 }]);
  });

  it("only a foreign subscription → nothing fetched, deleted, fallido without retries", async () => {
    const f = await setup();
    stubFetch({});
    await f.t.run((ctx) =>
      ctx.db.insert("pushSubscriptions", { userId: f.users.mozo, endpoint: "http://169.254.169.254/x", ...deviceKeys(), creadoEn: 0 }),
    );
    await enqueue(f, [f.users.mozo]);
    await runAll(f);
    expect(calls).toEqual([]);
    expect(await f.t.run((ctx) => ctx.db.query("pushSubscriptions").collect())).toEqual([]);
    expect(await deliveries(f)).toEqual([{ userId: f.users.mozo, estado: "fallido", intentos: 1 }]);
  });
});

describe("S15 (§9): suscripción vencida se elimina", () => {
  it("one live device is enough: only the expired one is deleted", async () => {
    const f = await setup();
    stubFetch({ [`${PUSH}1`]: [404], [`${PUSH}2`]: [201] });
    await subscribe(f, f.users.mozo, 1);
    await subscribe(f, f.users.mozo, 2);
    await enqueue(f, [f.users.mozo]);
    await runAll(f);
    const subs = await f.t.run((ctx) => ctx.db.query("pushSubscriptions").collect());
    expect(subs.map((s) => s.endpoint)).toEqual([`${PUSH}2`]);
    expect(await deliveries(f)).toEqual([{ userId: f.users.mozo, estado: "enviado", intentos: 1 }]);
  });

  it("410 deletes the subscription and every device expired → fallido without retries", async () => {
    const f = await setup();
    stubFetch({ [PUSH]: [410] });
    await subscribe(f, f.users.mozo, 1);
    await enqueue(f, [f.users.mozo]);
    await runAll(f);
    expect(await f.t.run((ctx) => ctx.db.query("pushSubscriptions").collect())).toEqual([]);
    expect(await deliveries(f)).toEqual([{ userId: f.users.mozo, estado: "fallido", intentos: 1 }]);
    expect(calls).toHaveLength(1);
  });
});
