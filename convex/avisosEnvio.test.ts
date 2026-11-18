// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { createECDH, randomBytes } from "node:crypto";
import webpush from "web-push";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { encolarAviso, type Aviso } from "./_lib/avisos";
import { setup, type Fixture } from "./_test/access.fixture";

const ensureUser = makeFunctionReference<"mutation">("users:ensureUser");

const aviso = (clave = "test:1"): Aviso => ({ clave, titulo: "Pedido nuevo", cuerpo: "Mesa 4: 2 ítems", url: "/cocina" });
const PUSH = "https://fcm.googleapis.com/fcm/send/";
const RESEND = "https://api.resend.com/emails";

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
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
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
const verify = (f: Fixture, userId: Id<"users">, emailVerificado = true) =>
  f.t.run((ctx) => ctx.db.patch(userId, { emailVerificado }));
const prefs = (f: Fixture, userId: Id<"users">, push: boolean, email: boolean) =>
  f.t.run((ctx) => ctx.db.insert("notificationPrefs", { userId, push, email }));
const enqueue = (f: Fixture, users: Id<"users">[], a = aviso()) =>
  f.t.run((ctx) => encolarAviso(ctx as unknown as MutationCtx, a, users));
const deliveries = (f: Fixture) =>
  f.t.run(async (ctx) =>
    (await ctx.db.query("notificationDeliveries").collect()).map(({ userId, canal, estado, intentos }) => ({
      userId,
      canal,
      estado,
      intentos,
    })),
  );
const runAll = (f: Fixture) => f.t.finishAllScheduledFunctions(() => vi.runAllTimers());

describe("S12: emails verificados", () => {
  it("ensureUser records whether the stored email is verified; an unverified claim never clears it", async () => {
    const f = await setup();
    const row = async (key: string) =>
      (await f.snapshot()).users.find((u) => u.tokenIdentifier.endsWith(`|${key}`))!;
    await f.asIdentity("a", { email: "a@example.com", emailVerified: false, name: "A" }).mutation(ensureUser, {});
    expect(await row("a")).toMatchObject({ email: "a@example.com", emailVerificado: false });
    await f.asIdentity("a", { email: "a@example.com", emailVerified: true, name: "A" }).mutation(ensureUser, {});
    expect(await row("a")).toMatchObject({ email: "a@example.com", emailVerificado: true });
    await f.asIdentity("a", { email: "otro@example.com", emailVerified: false, name: "A" }).mutation(ensureUser, {});
    expect(await row("a")).toMatchObject({ email: "a@example.com", emailVerificado: true });
  });
});

describe("S5, S7 (RF2, R1): cada evento elige canal según preferencias y suscripciones", () => {
  it("push when the user has a subscription and push on; email as fallback; nothing without a channel", async () => {
    const f = await setup();
    stubFetch({});
    const { mozo, cocina, encargado, dueno, gestor } = f.users;
    await subscribe(f, mozo, 1); // push
    await verify(f, cocina); // no push → email
    // encargado: no push, unverified email → no aviso
    await subscribe(f, dueno, 2);
    await verify(f, dueno);
    await prefs(f, dueno, false, true); // push off → email
    await subscribe(f, gestor, 3);
    await verify(f, gestor);
    await prefs(f, gestor, false, false); // both off → no aviso
    expect(await enqueue(f, [mozo, cocina, encargado, dueno, gestor])).toBe(3);
    expect(await deliveries(f)).toEqual([
      { userId: mozo, canal: "push", estado: "pendiente", intentos: 0 },
      { userId: cocina, canal: "email", estado: "pendiente", intentos: 0 },
      { userId: dueno, canal: "email", estado: "pendiente", intentos: 0 },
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
    expect(await deliveries(f)).toEqual([{ userId: f.users.mozo, canal: "push", estado: "enviado", intentos: 1 }]);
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
    expect(await deliveries(f)).toEqual([{ userId: f.users.mozo, canal: "push", estado: "enviado", intentos: 1 }]);
    const [{ url, init }] = calls;
    expect(url).toBe(`${PUSH}1`);
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toMatch(/^vapid t=/);
    expect(headers["Content-Encoding"]).toBe("aes128gcm");
    expect(Buffer.from(init.body as Uint8Array).toString("utf8")).not.toContain("Pedido nuevo");
  });

  it("email goes through Resend with the sandbox sender by default", async () => {
    const f = await setup();
    stubFetch({ [RESEND]: [200] });
    await verify(f, f.users.cocina);
    await enqueue(f, [f.users.cocina]);
    await runAll(f);
    expect(await deliveries(f)).toEqual([{ userId: f.users.cocina, canal: "email", estado: "enviado", intentos: 1 }]);
    const [{ url, init }] = calls;
    expect(url).toBe(RESEND);
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_test_key");
    expect(JSON.parse(init.body as string)).toEqual({
      from: "onboarding@resend.dev",
      to: ["cocina@example.com"],
      subject: "Pedido nuevo",
      text: "Mesa 4: 2 ítems",
    });
  });
});

describe("S10, S14 (R4, §8, §11): fallos y hasta 3 reintentos", () => {
  it("Resend caído → se reintenta y queda enviado cuando vuelve", async () => {
    const f = await setup();
    stubFetch({ [RESEND]: [500, 503, 200] });
    await verify(f, f.users.cocina);
    await enqueue(f, [f.users.cocina]);
    await runAll(f);
    expect(await deliveries(f)).toEqual([{ userId: f.users.cocina, canal: "email", estado: "enviado", intentos: 3 }]);
  });

  it("after the first attempt and 3 retries it is fallido, and nothing else is sent", async () => {
    const f = await setup();
    stubFetch({ [RESEND]: [500] });
    await verify(f, f.users.cocina);
    await enqueue(f, [f.users.cocina]);
    await runAll(f);
    expect(await deliveries(f)).toEqual([{ userId: f.users.cocina, canal: "email", estado: "fallido", intentos: 4 }]);
    expect(calls).toHaveLength(4);
  });

  it("a missing Resend key is a failed send, never a crash", async () => {
    const f = await setup();
    vi.stubEnv("RESEND_API_KEY", "");
    stubFetch({});
    await verify(f, f.users.cocina);
    await enqueue(f, [f.users.cocina]);
    await runAll(f);
    expect(await deliveries(f)).toEqual([{ userId: f.users.cocina, canal: "email", estado: "fallido", intentos: 4 }]);
    expect(calls).toEqual([]);
  });
});

describe("S15 (§9): suscripción vencida se elimina y se usa el respaldo", () => {
  it("410 deletes the subscription and the aviso goes by email", async () => {
    const f = await setup();
    stubFetch({ [PUSH]: [410], [RESEND]: [200] });
    await subscribe(f, f.users.mozo, 1);
    await verify(f, f.users.mozo);
    await enqueue(f, [f.users.mozo]);
    await runAll(f);
    expect(await f.t.run((ctx) => ctx.db.query("pushSubscriptions").collect())).toEqual([]);
    expect(await deliveries(f)).toEqual([{ userId: f.users.mozo, canal: "email", estado: "enviado", intentos: 1 }]);
    expect(calls.map((c) => c.url)).toEqual([`${PUSH}1`, RESEND]);
  });

  it("one live device is enough: only the expired one is deleted", async () => {
    const f = await setup();
    stubFetch({ [`${PUSH}1`]: [404], [`${PUSH}2`]: [201] });
    await subscribe(f, f.users.mozo, 1);
    await subscribe(f, f.users.mozo, 2);
    await enqueue(f, [f.users.mozo]);
    await runAll(f);
    const subs = await f.t.run((ctx) => ctx.db.query("pushSubscriptions").collect());
    expect(subs.map((s) => s.endpoint)).toEqual([`${PUSH}2`]);
    expect(await deliveries(f)).toEqual([{ userId: f.users.mozo, canal: "push", estado: "enviado", intentos: 1 }]);
  });

  it("expired and no verified email → fallido without retries", async () => {
    const f = await setup();
    stubFetch({ [PUSH]: [410] });
    await subscribe(f, f.users.mozo, 1);
    await enqueue(f, [f.users.mozo]);
    await runAll(f);
    expect(await deliveries(f)).toEqual([{ userId: f.users.mozo, canal: "push", estado: "fallido", intentos: 1 }]);
    expect(calls).toHaveLength(1);
  });
});
