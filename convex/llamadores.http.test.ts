// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { MSG, expectRejectedUnchanged, setup } from "./_test/access.fixture";

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);
type Motivo = "pedir_cuenta" | "quiero_pedir" | "necesito_algo" | "otro";
type MesaListada = {
  _id: Id<"tables">;
  sesion: { _id: Id<"tableSessions">; llamados: number; llamadosMotivos: { motivo: Motivo; texto: string | null }[] } | null;
};

const api = {
  crearMesas: mut<{ ids: Id<"tables">[] }>("salon:crearMesas"),
  mesas: qry<MesaListada[]>("salon:mesas"),
  abrir: mut<{ sessionId: Id<"tableSessions"> }>("mesas:abrir"),
  crearDispositivo: mut<{ id: Id<"waiterDevices">; secreto: string }>("llamadores:crearDispositivo"),
  actualizarDispositivo: mut("llamadores:actualizarDispositivo"),
  eliminarDispositivo: mut("llamadores:eliminarDispositivo"),
  dispositivos: qry<{ _id: Id<"waiterDevices"> }[]>("llamadores:dispositivos"),
  guardarRemoto: mut<{ id: Id<"waiterRemotes"> }>("llamadores:guardarRemoto"),
  voyMesa: mut<{ atendidos: number }>("llamados:voyMesa"),
};

const AHORA = Date.UTC(2026, 10, 25, 21, 0);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
});
afterEach(() => vi.useRealTimers());

const BOTONES = [
  { boton: "A", codigo: "3182D4", motivo: "pedir_cuenta" },
  { boton: "B", codigo: "3182D1", motivo: "quiero_pedir" },
  { boton: "C", codigo: "3182D2", motivo: "necesito_algo" },
  { boton: "D", codigo: "3182D8", motivo: "otro" },
];

/** Everything through the public API: admin creates the gateway and the remote, staff opens table 7. */
async function preparar(opts: { abrir?: boolean } = {}) {
  const f = await setup();
  const { ids } = await f.as("dueno").mutation(api.crearMesas, { numeros: [7] });
  const tableId = ids[0];
  const sessionId = opts.abrir === false ? null : (await f.as("mozo").mutation(api.abrir, { mesaId: tableId, comensales: 2 })).sessionId;
  const { id: dispositivoId, secreto } = await f.as("dueno").mutation(api.crearDispositivo, { nombre: "Gateway test" });
  await f.as("dueno").mutation(api.guardarRemoto, { nombre: "Control mesa 7", tableId, botones: BOTONES });
  return { f, tableId, sessionId, dispositivoId, secreto };
}

type S = Awaited<ReturnType<typeof preparar>>;
const llamados = (s: S) => s.f.t.run((ctx) => ctx.db.query("waiterCalls").collect());
const post = (s: S, init: { auth?: string | null; body?: string; headers?: Record<string, string> }) =>
  s.f.t.fetch("/llamador/evento", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(init.auth === null ? {} : { authorization: init.auth ?? `Bearer ${s.secreto}` }),
      ...init.headers,
    },
    body: init.body ?? "{}",
  });
const evento = (s: S, codigo: unknown, auth?: string | null) => post(s, { auth, body: JSON.stringify({ codigo }) });
async function esperar(s: S, res: Response, status: number, cuerpo: unknown) {
  expect(res.status).toBe(status);
  expect(await res.json()).toEqual(cuerpo);
  return s;
}
const sinLlamados = async (s: S) => expect(await llamados(s)).toEqual([]);

describe("POST /llamador/evento: rechazos", () => {
  it("sin Authorization → 401 unauthorized, sin llamados", async () => {
    const s = await preparar();
    await esperar(s, await evento(s, "3182D4", null), 401, { error: "unauthorized" });
    await sinLlamados(s);
  });

  it.each([
    ["esquema distinto", (x: string) => `Basic ${x}`],
    ["sin esquema", (x: string) => x],
    ["secreto corto", (x: string) => `Bearer ${x.slice(0, 63)}`],
    ["secreto no hex", () => `Bearer ${"z".repeat(64)}`],
    ["secreto largo", (x: string) => `Bearer ${x}0`],
  ])("bearer mal formado (%s) → 401 unauthorized, sin llamados", async (_n, armar) => {
    const s = await preparar();
    await esperar(s, await evento(s, "3182D4", armar(s.secreto)), 401, { error: "unauthorized" });
    await sinLlamados(s);
  });

  it("secreto bien formado pero desconocido → 401, sin llamados ni ultimoUsoEn", async () => {
    const s = await preparar();
    await esperar(s, await evento(s, "3182D4", `Bearer ${"c".repeat(64)}`), 401, { error: "unauthorized" });
    await sinLlamados(s);
    const d = await s.f.t.run((ctx) => ctx.db.get(s.dispositivoId));
    expect(d?.ultimoUsoEn).toBeUndefined();
  });

  it("gateway revocado (activo:false vía actualizarDispositivo) → 401, sin llamados; reactivado vuelve a funcionar", async () => {
    const s = await preparar();
    await s.f.as("dueno").mutation(api.actualizarDispositivo, { dispositivoId: s.dispositivoId, activo: false });
    await esperar(s, await evento(s, "3182D4"), 401, { error: "unauthorized" });
    await sinLlamados(s);
    await s.f.as("dueno").mutation(api.actualizarDispositivo, { dispositivoId: s.dispositivoId, activo: true });
    await esperar(s, await evento(s, "3182D4"), 200, { ok: true, estado: "creado" });
  });

  it("gateway eliminado → desaparece de la lista, audita, 401 sin llamados ni ultimoUsoEn; eliminar o editar de nuevo es NOT_FOUND", async () => {
    const s = await preparar();
    await s.f.as("dueno").mutation(api.eliminarDispositivo, { dispositivoId: s.dispositivoId });
    expect(await s.f.as("dueno").query(api.dispositivos, {})).toEqual([]);
    expect(await s.f.t.run((ctx) => ctx.db.get(s.dispositivoId))).toBeNull();
    const aud = await s.f.t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).filter((r) => r.accion === "waiterDevices.delete"));
    expect(aud).toHaveLength(1);
    expect(aud[0]).toMatchObject({ entidad: "waiterDevices", entidadId: s.dispositivoId, antes: { nombre: "Gateway test", activo: true }, despues: null });
    await esperar(s, await evento(s, "3182D4"), 401, { error: "unauthorized" });
    await sinLlamados(s);
    await expectRejectedUnchanged(s.f, () => s.f.as("dueno").mutation(api.eliminarDispositivo, { dispositivoId: s.dispositivoId }), "NOT_FOUND");
    await expectRejectedUnchanged(s.f, () => s.f.as("dueno").mutation(api.actualizarDispositivo, { dispositivoId: s.dispositivoId, activo: true }), "NOT_FOUND");
  });

  it("eliminar un gateway necesita settings.manage y no cambia nada sin permiso", async () => {
    const s = await preparar();
    await expectRejectedUnchanged(s.f, () => s.f.as("encargado").mutation(api.eliminarDispositivo, { dispositivoId: s.dispositivoId }), "FORBIDDEN", MSG.noPermission);
  });

  it("JSON inválido → 400 invalid_json", async () => {
    const s = await preparar();
    await esperar(s, await post(s, { body: "{no es json" }), 400, { error: "invalid_json" });
    await sinLlamados(s);
  });

  it.each([
    ["objeto sin codigo", "{}"],
    ["codigo no string", JSON.stringify({ codigo: 123 })],
    ["null", "null"],
    ["array", "[]"],
  ])("payload inválido (%s) → 400 invalid_payload", async (_n, body) => {
    const s = await preparar();
    await esperar(s, await post(s, { body }), 400, { error: "invalid_payload" });
    await sinLlamados(s);
  });

  it.each(["", "12345", "3182D40", "ZZZZZZ", "3182 D4"])("codigo %j no es 6 hex → 400 invalid_code", async (codigo) => {
    const s = await preparar();
    await esperar(s, await evento(s, codigo), 400, { error: "invalid_code" });
    await sinLlamados(s);
  });

  it("cuerpo de más de 256 caracteres → 413 payload_too_large", async () => {
    const s = await preparar();
    const body = JSON.stringify({ codigo: "3182D4", relleno: "x".repeat(300) });
    await esperar(s, await post(s, { body }), 413, { error: "payload_too_large" });
    await sinLlamados(s);
  });

  it("content-length declarado > 256 → 413 payload_too_large", async () => {
    const s = await preparar();
    await esperar(s, await post(s, { body: JSON.stringify({ codigo: "3182D4" }), headers: { "content-length": "300" } }), 413, {
      error: "payload_too_large",
    });
    await sinLlamados(s);
  });

  it("código desconocido → 404 unknown_code", async () => {
    const s = await preparar();
    await esperar(s, await evento(s, "FFFFFF"), 404, { error: "unknown_code" });
    await sinLlamados(s);
  });

  it("mesa sin sesión abierta → 409 mesa_cerrada, sin llamados", async () => {
    const s = await preparar({ abrir: false });
    await esperar(s, await evento(s, "3182D4"), 409, { error: "mesa_cerrada" });
    await sinLlamados(s);
  });
});

describe("POST /llamador/evento: camino feliz", () => {
  it("crea un llamado origen dispositivo con el motivo de la configuración del botón", async () => {
    const s = await preparar();
    await esperar(s, await evento(s, "3182D1"), 200, { ok: true, estado: "creado" });
    const calls = await llamados(s);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      sessionId: s.sessionId, tableId: s.tableId, motivo: "quiero_pedir", origen: "dispositivo", estado: "activo",
    });
    expect(calls[0].texto).toBeUndefined();
    expect(calls[0].accesoId).toBeUndefined();
  });

  it("el motivo sale de la configuración, no del request; el botón «otro» lleva texto «Llamador físico»", async () => {
    const s = await preparar();
    const res = await post(s, { body: JSON.stringify({ codigo: "3182D8", motivo: "pedir_cuenta" }) });
    await esperar(s, res, 200, { ok: true, estado: "creado" });
    expect(await llamados(s)).toMatchObject([{ motivo: "otro", texto: "Llamador físico", origen: "dispositivo" }]);
  });

  it("normaliza mayúsculas/minúsculas del código y del secreto en el bearer", async () => {
    const s = await preparar();
    await esperar(s, await evento(s, "3182d4", `Bearer ${s.secreto.toUpperCase()}`), 200, { ok: true, estado: "creado" });
    expect(await llamados(s)).toMatchObject([{ motivo: "pedir_cuenta" }]);
    vi.setSystemTime(AHORA + 5_000);
    await esperar(s, await evento(s, "3182D4"), 200, { ok: true, estado: "duplicado" });
    expect(await llamados(s)).toHaveLength(1);
  });

  it("repetido dentro de 1,5 s; pasado ese lapso el mismo botón es duplicado; sigue 1 llamado activo", async () => {
    const s = await preparar();
    await esperar(s, await evento(s, "3182D4"), 200, { ok: true, estado: "creado" });
    vi.setSystemTime(AHORA + 500);
    await esperar(s, await evento(s, "3182D4"), 200, { ok: true, estado: "repetido" });
    expect(await llamados(s)).toHaveLength(1);
    vi.setSystemTime(AHORA + 3_000);
    await esperar(s, await evento(s, "3182D4"), 200, { ok: true, estado: "duplicado" });
    const calls = await llamados(s);
    expect(calls).toHaveLength(1);
    expect(calls[0].estado).toBe("activo");
  });

  it("otro botón (otro motivo) de la misma mesa crea un segundo llamado activo", async () => {
    const s = await preparar();
    await esperar(s, await evento(s, "3182D4"), 200, { ok: true, estado: "creado" });
    await esperar(s, await evento(s, "3182D1"), 200, { ok: true, estado: "creado" });
    expect((await llamados(s)).map((c) => c.motivo).sort()).toEqual(["pedir_cuenta", "quiero_pedir"]);
  });

  it("aparece en Mis mesas (salon:mesas) y «Voy» del mozo lo deja atendido", async () => {
    const s = await preparar();
    await evento(s, "3182D4");
    vi.setSystemTime(AHORA + 10_000);
    await evento(s, "3182D8");
    const antes = (await s.f.as("mozo").query(api.mesas, {})).find((m) => m._id === s.tableId);
    expect(antes?.sesion).toMatchObject({
      llamados: 2,
      llamadosMotivos: [
        { motivo: "pedir_cuenta", texto: null },
        { motivo: "otro", texto: "Llamador físico" },
      ],
    });
    expect(await s.f.as("mozo").mutation(api.voyMesa, { sessionId: s.sessionId! })).toEqual({ atendidos: 2 });
    const calls = await llamados(s);
    expect(calls.map((c) => c.estado)).toEqual(["atendido", "atendido"]);
    expect(calls[0]).toMatchObject({ atendidoPor: s.f.users.mozo });
    const despues = (await s.f.as("mozo").query(api.mesas, {})).find((m) => m._id === s.tableId);
    expect(despues?.sesion).toMatchObject({ llamados: 0, llamadosMotivos: [] });
  });

  it("tras «Voy», el mismo botón crea un llamado nuevo", async () => {
    const s = await preparar();
    await evento(s, "3182D4");
    await s.f.as("mozo").mutation(api.voyMesa, { sessionId: s.sessionId! });
    vi.setSystemTime(AHORA + 5_000);
    await esperar(s, await evento(s, "3182D4"), 200, { ok: true, estado: "creado" });
    expect((await llamados(s)).map((c) => c.estado).sort()).toEqual(["activo", "atendido"]);
  });
});

describe("dispositivos y remotos: credencial y permisos", () => {
  it("crearDispositivo guarda sólo el hash SHA-256; el secreto devuelto no se persiste y autentica por HTTP", async () => {
    const s = await preparar();
    expect(s.secreto).toMatch(/^[0-9a-f]{64}$/);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s.secreto));
    const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    const filas = await s.f.t.run((ctx) => ctx.db.query("waiterDevices").collect());
    expect(filas).toHaveLength(1);
    expect(filas[0].secretoHash).toBe(hash);
    expect(JSON.stringify(filas)).not.toContain(s.secreto);
    const listado = await s.f.as("dueno").query(qry("llamadores:dispositivos"), {});
    expect(JSON.stringify(listado)).not.toContain(s.secreto);
    expect(JSON.stringify(listado)).not.toContain(hash);
    const auditoria = await s.f.t.run((ctx) => ctx.db.query("auditLog").collect());
    expect(JSON.stringify(auditoria)).not.toContain(s.secreto);
    await esperar(s, await evento(s, "3182D4"), 200, { ok: true, estado: "creado" });
    expect(((await s.f.t.run((ctx) => ctx.db.get(s.dispositivoId))))?.ultimoUsoEn).toBeTypeOf("number");
  });

  it("sin settings.manage, crearDispositivo se rechaza y no crea nada", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, f.as("mozo").mutation(api.crearDispositivo, { nombre: "Intruso" }), "FORBIDDEN", MSG.noPermission);
    expect(await f.t.run((ctx) => ctx.db.query("waiterDevices").collect())).toEqual([]);
  });

  it("sin settings.manage, guardarRemoto se rechaza y no crea remotos ni botones", async () => {
    const f = await setup();
    const { ids } = await f.as("dueno").mutation(api.crearMesas, { numeros: [7] });
    await expectRejectedUnchanged(
      f,
      f.as("mozo").mutation(api.guardarRemoto, { nombre: "Control", tableId: ids[0], botones: BOTONES }),
      "FORBIDDEN",
      MSG.noPermission,
    );
    expect(await f.t.run((ctx) => ctx.db.query("waiterRemotes").collect())).toEqual([]);
    expect(await f.t.run((ctx) => ctx.db.query("waiterRemoteButtons").collect())).toEqual([]);
  });
});
