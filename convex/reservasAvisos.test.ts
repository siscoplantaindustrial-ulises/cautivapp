// @vitest-environment edge-runtime
import { createECDH, randomBytes } from "node:crypto";
import webpush from "web-push";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { MENSAJES_RESERVA } from "./_lib/reservas";
import { expectError, expectRejectedUnchanged, setup, type Fixture } from "./_test/access.fixture";
import { AHORA, CONFIG, RESERVA, ar, avisos, configurar, panel, reservas, todas } from "./_test/reservas.helper";

/**
 * reservas S9: push to staff on every new reservation, diner opt-in by token, day-of reminder.
 */
const FCM = "https://fcm.googleapis.com/fcm/send/";
const DINER = "https://updates.push.services.mozilla.com/diner/";
let calls: string[];

beforeEach(() => {
  const keys = webpush.generateVAPIDKeys();
  vi.stubEnv("VAPID_PUBLIC_KEY", keys.publicKey);
  vi.stubEnv("VAPID_PRIVATE_KEY", keys.privateKey);
  vi.stubEnv("VAPID_SUBJECT", "mailto:avisos@example.com");
  vi.useFakeTimers();
  vi.setSystemTime(ar("2026-11-19T09:00")); // jueves 19/11/2026 09:00, hora del bar (el reloj solo avanza)
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      calls.push(url);
      return new Response(null, { status: 201 });
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function deviceKeys() {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return { p256dh: ecdh.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") };
}
const dispositivo = (n: number) => ({ endpoint: `${DINER}${n}`, ...deviceKeys() });

async function listo() {
  const f = await setup();
  await configurar(f);
  return f;
}
/** Every user has a staff device, so each one has a channel. */
async function conPersonalSuscrito() {
  const f = await listo();
  await f.t.run(async (ctx) => {
    for (const [n, userId] of Object.values(f.users).entries()) {
      await ctx.db.insert("pushSubscriptions", { userId, endpoint: `${FCM}${n}`, ...deviceKeys(), creadoEn: 0 });
    }
  });
  return f;
}
const reservar = (f: Fixture, over: Record<string, unknown> = {}) => f.t.mutation(reservas.crear, { ...RESERVA, ...over });
const entregas = (f: Fixture) => f.t.run((ctx) => ctx.db.query("notificationDeliveries").collect());
const subsDe = (f: Fixture) => f.t.run((ctx) => ctx.db.query("reservationPushSubscriptions").collect());
const correr = (f: Fixture) => f.t.finishAllScheduledFunctions(() => vi.runAllTimers());
const programadas = (f: Fixture) =>
  f.t.run(async (ctx) =>
    (await ctx.db.system.query("_scheduled_functions").collect())
      .filter((s) => s.name.includes("reservasAvisos"))
      .map((s) => s.scheduledTime),
  );
const dePersonal = (f: Fixture): Id<"users">[] => [f.users.dueno, f.users.encargado, f.users.gestor].sort();
const cambiarEstado = (f: Fixture, estado: "finalizada" | "no_presentada") =>
  f.t.run(async (ctx) => ctx.db.patch((await ctx.db.query("reservations").first())!._id, { estado }));

describe("S9: push al personal con reservations.manage por cada reserva nueva", () => {
  it("una reserva pública avisa una vez a cada suscripto con el permiso, con texto corto y enlace al panel", async () => {
    const f = await conPersonalSuscrito();
    await reservar(f);
    const rows = await entregas(f);
    expect(rows.map((d) => d.userId).sort()).toEqual(dePersonal(f));
    const [r] = await todas(f);
    for (const d of rows) {
      expect(d).toMatchObject({
        clave: `reserva.nueva:${r._id}`,
        titulo: "Reserva nueva",
        cuerpo: "Jue 19/11 · 20:00 · 4 personas · Ana Pérez",
        url: "/panel/reservas",
        estado: "pendiente",
      });
    }
    await correr(f);
    expect((await entregas(f)).every((d) => d.estado === "enviado")).toBe(true);
    expect(calls.filter((u) => u.startsWith(FCM))).toHaveLength(3);
  });

  it("cada reserva nueva genera su aviso", async () => {
    const f = await conPersonalSuscrito();
    await reservar(f);
    await reservar(f, { hora: "21:30", personas: 1 });
    const rows = await entregas(f);
    expect(rows).toHaveLength(6);
    expect(new Set(rows.map((d) => d.clave)).size).toBe(2);
  });

  it("una reserva cargada por teléfono por el encargado también avisa", async () => {
    const f = await conPersonalSuscrito();
    await f.as("encargado").mutation(panel.crear, { ...RESERVA, personas: 2 });
    const rows = await entregas(f);
    expect(rows.map((d) => d.userId).sort()).toEqual(dePersonal(f));
    expect(rows[0].cuerpo).toBe("Jue 19/11 · 20:00 · 2 personas · Ana Pérez");
  });

  it("sin suscripción o con push apagado no hay aviso; mozo y cocina no tienen el permiso", async () => {
    const f = await listo();
    await f.t.run(async (ctx) => {
      await ctx.db.insert("pushSubscriptions", { userId: f.users.dueno, endpoint: `${FCM}1`, ...deviceKeys(), creadoEn: 0 });
      await ctx.db.insert("pushSubscriptions", { userId: f.users.encargado, endpoint: `${FCM}2`, ...deviceKeys(), creadoEn: 0 });
      await ctx.db.insert("notificationPrefs", { userId: f.users.encargado, push: false });
      await ctx.db.insert("pushSubscriptions", { userId: f.users.mozo, endpoint: `${FCM}3`, ...deviceKeys(), creadoEn: 0 });
    });
    await reservar(f);
    expect((await entregas(f)).map((d) => d.userId)).toEqual([f.users.dueno]);
  });

  it("una reserva rechazada no avisa a nadie", async () => {
    const f = await conPersonalSuscrito();
    await expectRejectedUnchanged(f, () => reservar(f, { personas: 99 }), "INVALID_INPUT", MENSAJES_RESERVA.personas);
    expect(await entregas(f)).toEqual([]);
  });
});

describe("S9: el comensal activa y desactiva el aviso con el token de su reserva", () => {
  it("suscribir guarda el dispositivo ligado a la reserva y estado lo refleja", async () => {
    const f = await listo();
    const { token } = await reservar(f);
    expect(await f.t.query(avisos.estado, { token })).toMatchObject({ activo: false });
    const d = dispositivo(1);
    expect(await f.t.mutation(avisos.suscribir, { token, ...d })).toBeNull();
    const [r] = await todas(f);
    expect(await subsDe(f)).toMatchObject([{ reservaId: r._id, ...d }]);
    expect(await f.t.query(avisos.estado, { token })).toMatchObject({ activo: true });
  });

  it("estado informa cuándo sale el recordatorio: 12:00 del día, o null si ya no es posible", async () => {
    const f = await listo();
    const manana = await reservar(f, { fecha: "2026-11-20" });
    expect(await f.t.query(avisos.estado, { token: manana.token })).toEqual({ activo: false, recordatorioEn: ar("2026-11-20T12:00") });
    vi.setSystemTime(ar("2026-11-19T12:30"));
    const hoy = await reservar(f, { hora: "21:30" });
    expect(await f.t.query(avisos.estado, { token: hoy.token })).toEqual({ activo: false, recordatorioEn: null });
    expect(await f.t.query(avisos.estado, { token: "0".repeat(32) })).toEqual({ activo: false, recordatorioEn: null });
  });

  it("volver a suscribir reemplaza el dispositivo: queda uno solo", async () => {
    const f = await listo();
    const { token } = await reservar(f);
    await f.t.mutation(avisos.suscribir, { token, ...dispositivo(1) });
    await f.t.mutation(avisos.suscribir, { token, ...dispositivo(2) });
    expect((await subsDe(f)).map((s) => s.endpoint)).toEqual([`${DINER}2`]);
  });

  it("desuscribir borra el dispositivo y no toca la reserva", async () => {
    const f = await listo();
    const { token } = await reservar(f);
    await f.t.mutation(avisos.suscribir, { token, ...dispositivo(1) });
    expect(await f.t.mutation(avisos.desuscribir, { token })).toBe(true);
    expect(await subsDe(f)).toEqual([]);
    expect(await f.t.mutation(avisos.desuscribir, { token })).toBe(false);
    expect((await todas(f))[0].estado).toBe("confirmada");
  });

  it.each([
    ["desconocido", "0".repeat(32)],
    ["mal formado", "abc"],
  ])("token %s: se rechaza y no cambia nada", async (_n, token) => {
    const f = await listo();
    await reservar(f);
    await expectRejectedUnchanged(f, () => f.t.mutation(avisos.suscribir, { token, ...dispositivo(1) }), "NOT_FOUND");
    await expectRejectedUnchanged(f, () => f.t.mutation(avisos.desuscribir, { token }), "NOT_FOUND");
    expect(await f.t.query(avisos.estado, { token })).toMatchObject({ activo: false });
  });

  it("un token no lee ni borra la suscripción de otra reserva", async () => {
    const f = await listo();
    const a = await reservar(f);
    const b = await reservar(f, { hora: "21:30", telefono: "11 5555-9999" });
    await f.t.mutation(avisos.suscribir, { token: b.token, ...dispositivo(2) });
    expect(await f.t.query(avisos.estado, { token: a.token })).toMatchObject({ activo: false });
    expect(await f.t.mutation(avisos.desuscribir, { token: a.token })).toBe(false);
    expect(await subsDe(f)).toHaveLength(1);
    expect(await f.t.query(avisos.estado, { token: b.token })).toMatchObject({ activo: true });
  });

  it("suscripciones inválidas o enormes se rechazan sin guardar nada", async () => {
    const f = await listo();
    const { token } = await reservar(f);
    const ok = dispositivo(1);
    for (const mala of [
      { ...ok, endpoint: "http://insegura.example/x" },
      { ...ok, endpoint: `${DINER}${"a".repeat(3000)}` },
      { ...ok, p256dh: "no es base64url!" },
      { ...ok, auth: "" },
    ]) {
      await expectRejectedUnchanged(f, () => f.t.mutation(avisos.suscribir, { token, ...mala }), "INVALID_INPUT");
    }
  });

  it("una reserva cancelada o ya empezada no acepta suscripción", async () => {
    const f = await listo();
    const { token } = await reservar(f);
    await f.t.mutation(reservas.cancelar, { token });
    await expectRejectedUnchanged(f, () => f.t.mutation(avisos.suscribir, { token, ...dispositivo(1) }), "INVALID_TRANSITION", "Esta reserva ya no admite avisos.");
    const otra = await reservar(f, { hora: "21:30" });
    vi.setSystemTime(ar("2026-11-19T21:31"));
    await expectRejectedUnchanged(f, () => f.t.mutation(avisos.suscribir, { token: otra.token, ...dispositivo(1) }), "CONFLICT", "Esta reserva ya no admite avisos.");
  });
});

describe("S9: recordatorio a las 12:00 del día de la reserva", () => {
  it("se programa a las 12:00 hora del bar del día de la reserva", async () => {
    const f = await listo();
    await reservar(f, { fecha: "2026-11-20" });
    expect(await programadas(f)).toEqual([ar("2026-11-20T12:00")]);
  });

  it("una reserva de hoy hecha antes de las 12:00 programa las 12:00 de hoy", async () => {
    const f = await listo();
    await reservar(f);
    expect(await programadas(f)).toEqual([ar("2026-11-19T12:00")]);
  });

  it("con una ventana que incluye las 12:00, solo se programa si las 12:00 son anteriores a la hora elegida", async () => {
    const f = await setup();
    await configurar(f, { ...CONFIG, desde: "11:00", hasta: "13:00" });
    await reservar(f, { fecha: "2026-11-20", hora: "11:30" });
    await reservar(f, { fecha: "2026-11-20", hora: "12:00", telefono: "11 4444-0001" });
    expect(await programadas(f)).toEqual([]);
    await reservar(f, { fecha: "2026-11-20", hora: "12:01", telefono: "11 4444-0002" });
    expect(await programadas(f)).toEqual([ar("2026-11-20T12:00")]);
  });

  it("hecha desde las 12:00 del mismo día no programa recordatorio", async () => {
    const f = await listo();
    vi.setSystemTime(AHORA);
    await reservar(f); // 12:00 en punto: el momento ya llegó
    vi.setSystemTime(ar("2026-11-19T12:30"));
    await reservar(f, { hora: "21:30" });
    expect(await programadas(f)).toEqual([]);
  });

  it("con aviso activado manda un push al comensal, una sola vez, con hora, personas y enlace", async () => {
    const f = await listo();
    const { token } = await reservar(f, { fecha: "2026-11-20" });
    await f.t.mutation(avisos.suscribir, { token, ...dispositivo(1) });
    await correr(f);
    const rows = await entregas(f);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      titulo: "Hoy tenés tu reserva",
      cuerpo: "Te esperamos a las 20:00 · 4 personas",
      url: `/reserva/${token}`,
      estado: "enviado",
    });
    expect(rows[0].userId).toBeUndefined();
    expect(calls.filter((u) => u.startsWith(DINER))).toEqual([`${DINER}1`]);
  });

  it("dedup: disparar el recordatorio dos veces no manda dos", async () => {
    const f = await listo();
    const { token } = await reservar(f, { fecha: "2026-11-20" });
    await f.t.mutation(avisos.suscribir, { token, ...dispositivo(1) });
    const [r] = await todas(f);
    vi.setSystemTime(ar("2026-11-20T12:00"));
    await f.t.mutation(avisos.recordar, { recordId: r._id });
    await f.t.mutation(avisos.recordar, { recordId: r._id });
    expect(await entregas(f)).toHaveLength(1);
  });

  it("sin suscripción del comensal no hay recordatorio", async () => {
    const f = await listo();
    await reservar(f, { fecha: "2026-11-20" });
    await correr(f);
    expect(await entregas(f)).toEqual([]);
  });

  it("si el comensal desactivó el aviso antes de las 12:00 no se manda", async () => {
    const f = await listo();
    const { token } = await reservar(f, { fecha: "2026-11-20" });
    await f.t.mutation(avisos.suscribir, { token, ...dispositivo(1) });
    await f.t.mutation(avisos.desuscribir, { token });
    await correr(f);
    expect(await entregas(f)).toEqual([]);
    expect(calls).toEqual([]);
  });

  it.each([
    ["cancelada", (f: Fixture, token: string) => f.t.mutation(reservas.cancelar, { token })],
    ["finalizada", (f: Fixture) => cambiarEstado(f, "finalizada")],
    ["no_presentada", (f: Fixture) => cambiarEstado(f, "no_presentada")],
  ])("una reserva %s no recibe recordatorio", async (_n, cambiar) => {
    const f = await listo();
    const { token } = await reservar(f, { fecha: "2026-11-20" });
    await f.t.mutation(avisos.suscribir, { token, ...dispositivo(1) });
    await cambiar(f, token);
    await correr(f);
    expect(await entregas(f)).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("recordar con un id inexistente falla como cualquier procesador de registros", async () => {
    const f = await listo();
    await expectError(f.t.mutation(avisos.recordar, { recordId: "no-es-un-id" }), "NOT_FOUND");
  });
});

describe("S9: las entregas de usuario y de reserva no se cruzan", () => {
  it("un usuario del personal que además tiene dispositivo de reserva: cada aviso llega solo a sus dispositivos", async () => {
    const f = await listo();
    await f.t.run((ctx) =>
      ctx.db.insert("pushSubscriptions", { userId: f.users.dueno, endpoint: `${FCM}dueno`, ...deviceKeys(), creadoEn: 0 }),
    );
    const { token } = await reservar(f, { fecha: "2026-11-20" });
    await f.t.mutation(avisos.suscribir, { token, ...dispositivo(1) });

    // Staff aviso (reserva nueva) goes out first: only the user's device.
    vi.setSystemTime(ar("2026-11-19T09:30"));
    vi.advanceTimersByTime(1000);
    await f.t.finishInProgressScheduledFunctions();
    const [staff] = (await entregas(f)).filter((d) => d.userId !== undefined);
    expect(staff).toMatchObject({ userId: f.users.dueno, titulo: "Reserva nueva", estado: "enviado" });
    expect(calls).toEqual([`${FCM}dueno`]);

    // Then the reminder: only the reservation device.
    await correr(f);
    const recordatorio = (await entregas(f)).find((d) => d.reservaId !== undefined)!;
    expect(recordatorio).toMatchObject({ titulo: "Hoy tenés tu reserva", estado: "enviado" });
    expect(recordatorio.userId).toBeUndefined();
    expect(calls).toEqual([`${FCM}dueno`, `${DINER}1`]);
  });
});

describe("S9: token desconocido o mal formado no toca las suscripciones guardadas", () => {
  it.each([
    ["desconocido", "0".repeat(32)],
    ["mal formado", "no-es-un-token"],
  ])("suscribir y desuscribir con un token %s → NOT_FOUND y las suscripciones quedan igual", async (_n, token) => {
    const f = await listo();
    const propia = await reservar(f);
    await f.t.mutation(avisos.suscribir, { token: propia.token, ...dispositivo(1) });
    const antes = await subsDe(f);
    await expectRejectedUnchanged(f, () => f.t.mutation(avisos.suscribir, { token, ...dispositivo(2) }), "NOT_FOUND");
    await expectRejectedUnchanged(f, () => f.t.mutation(avisos.desuscribir, { token }), "NOT_FOUND");
    expect(await subsDe(f)).toEqual(antes);
    expect(antes).toHaveLength(1);
  });
});
