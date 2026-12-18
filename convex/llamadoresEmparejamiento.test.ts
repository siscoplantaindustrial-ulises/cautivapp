// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { MSG, expectError, expectRejectedUnchanged, setup } from "./_test/access.fixture";

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);
type Boton = "A" | "B" | "C" | "D";
type Estado = {
  estado: "activo" | "completo" | "cancelado" | "expirado";
  nombre: string;
  tableId: Id<"tables">;
  remotoId: Id<"waiterRemotes"> | null;
  expiraEn: number;
  capturas: { boton: Boton; codigo: string }[];
  siguienteBoton: Boton | null;
  aviso: string | null;
};

const api = {
  crearMesas: mut<{ ids: Id<"tables">[] }>("salon:crearMesas"),
  abrir: mut<{ sessionId: Id<"tableSessions"> }>("mesas:abrir"),
  crearDispositivo: mut<{ id: Id<"waiterDevices">; secreto: string }>("llamadores:crearDispositivo"),
  actualizarDispositivo: mut("llamadores:actualizarDispositivo"),
  guardarRemoto: mut<{ id: Id<"waiterRemotes"> }>("llamadores:guardarRemoto"),
  eliminarRemoto: mut("llamadores:eliminarRemoto"),
  remotos: qry<{ _id: Id<"waiterRemotes">; nombre: string; botones: { boton: Boton; codigo: string }[] }[]>("llamadores:remotos"),
  iniciar: mut<Id<"waiterPairings">>("llamadores:iniciarEmparejamiento"),
  cancelar: mut("llamadores:cancelarEmparejamiento"),
  emparejamiento: qry<Estado>("llamadores:emparejamiento"),
};

const AHORA = Date.UTC(2026, 10, 25, 21, 0);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
});
afterEach(() => vi.useRealTimers());

const MOTIVOS = ["pedir_cuenta", "quiero_pedir", "necesito_algo", "otro"] as const;
const botonesDe = (codigos: string[]) => codigos.map((codigo, i) => ({ boton: "ABCD"[i] as Boton, codigo, motivo: MOTIVOS[i] }));
const NOMBRE = "El nombre debe tener entre 1 y 60 caracteres.";
const OTRO = ["111111", "111112", "111113", "111114"];
const NUEVO = ["AAAAA1", "AAAAA2", "AAAAA3", "AAAAA4"];

async function preparar() {
  const f = await setup();
  const { ids } = await f.as("dueno").mutation(api.crearMesas, { numeros: [7, 8] });
  const [mesa7, mesa8] = ids;
  await f.as("mozo").mutation(api.abrir, { mesaId: mesa7, comensales: 2 });
  const { secreto, id: dispositivoId } = await f.as("dueno").mutation(api.crearDispositivo, { nombre: "Gateway" });
  return { f, mesa7, mesa8, secreto, dispositivoId };
}
type S = Awaited<ReturnType<typeof preparar>>;
const evento = (s: S, codigo: string, auth?: string) =>
  s.f.t.fetch("/llamador/evento", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: auth ?? `Bearer ${s.secreto}` },
    body: JSON.stringify({ codigo }),
  });
const llamados = (s: S) => s.f.t.run((ctx) => ctx.db.query("waiterCalls").collect());
const iniciar = (s: S, extra: Args = {}) => s.f.as("dueno").mutation(api.iniciar, { nombre: "Control nuevo", tableId: s.mesa8, ...extra });
const ver = (s: S, id: Id<"waiterPairings">) => s.f.as("dueno").query(api.emparejamiento, { emparejamientoId: id });
async function capturar(s: S, codigo: string, boton: Boton) {
  const res = await evento(s, codigo);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true, estado: "emparejado", boton });
}

describe("emparejamiento: captura guiada (S6, S7)", () => {
  it("iniciar devuelve un emparejamiento activo con ventana de 2 minutos y 'Presioná A'", async () => {
    const s = await preparar();
    const id = await iniciar(s);
    const e = await ver(s, id);
    expect(e).toEqual({
      estado: "activo", nombre: "Control nuevo", tableId: s.mesa8, remotoId: null,
      expiraEn: e.expiraEn, capturas: [], siguienteBoton: "A", aviso: null,
    });
    expect(e.expiraEn - AHORA).toBeGreaterThanOrEqual(120_000);
    expect(e.expiraEn - AHORA).toBeLessThan(121_000);
  });

  it("captura A→B→C→D en orden por HTTP (200) y queda 'completo' con 4", async () => {
    const s = await preparar();
    const id = await iniciar(s);
    for (const [i, c] of NUEVO.entries()) {
      await capturar(s, c, "ABCD"[i] as Boton);
      const e = await ver(s, id);
      expect(e.capturas).toEqual(NUEVO.slice(0, i + 1).map((codigo, j) => ({ boton: "ABCD"[j], codigo })));
      expect(e.siguienteBoton).toBe(i < 3 ? "ABCD"[i + 1] : null);
      expect(e.estado).toBe(i < 3 ? "activo" : "completo");
    }
    expect(await llamados(s)).toEqual([]);
  });

  it("después de completo, un código nuevo vuelve al flujo normal (404 unknown_code) y no captura", async () => {
    const s = await preparar();
    const id = await iniciar(s);
    for (const [i, c] of NUEVO.entries()) await capturar(s, c, "ABCD"[i] as Boton);
    const res = await evento(s, "BBBBB1");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "unknown_code" });
    expect((await ver(s, id)).capturas).toHaveLength(4);
  });

  it("el mismo código dos veces no ocupa dos letras (200 emparejado_repetido)", async () => {
    const s = await preparar();
    const id = await iniciar(s);
    await capturar(s, NUEVO[0], "A");
    const res = await evento(s, NUEVO[0].toLowerCase());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, estado: "emparejado_repetido" });
    expect((await ver(s, id)).capturas).toEqual([{ boton: "A", codigo: NUEVO[0] }]);
    await capturar(s, NUEVO[1], "B");
  });

  it("un código de OTRO control no se captura: aviso y el llamado sigue su flujo normal", async () => {
    const s = await preparar();
    await s.f.as("dueno").mutation(api.guardarRemoto, { nombre: "Control mesa 7", tableId: s.mesa7, botones: botonesDe(OTRO) });
    const id = await iniciar(s);
    const res = await evento(s, OTRO[0]);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, estado: "creado" });
    const e = await ver(s, id);
    expect(e.capturas).toEqual([]);
    expect(e.siguienteBoton).toBe("A");
    expect(e.aviso).toBe("Ese botón ya es del control Control mesa 7");
    expect(await llamados(s)).toHaveLength(1);
    await capturar(s, NUEVO[0], "A");
  });

  it("re-emparejar: los códigos del propio control sí se capturan", async () => {
    const s = await preparar();
    const { id: remotoId } = await s.f.as("dueno").mutation(api.guardarRemoto, { nombre: "Control mesa 7", tableId: s.mesa7, botones: botonesDe(OTRO) });
    const id = await iniciar(s, { tableId: s.mesa7, nombre: "Control mesa 7", remotoId });
    await capturar(s, OTRO[2], "A");
    await capturar(s, NUEVO[0], "B");
    const e = await ver(s, id);
    expect(e.remotoId).toBe(remotoId);
    expect(e.aviso).toBeNull();
    expect(await llamados(s)).toEqual([]);
  });

  it("expira pasados 120 s: estado 'expirado', vuelve 404 unknown_code y no captura", async () => {
    const s = await preparar();
    const id = await iniciar(s);
    await capturar(s, NUEVO[0], "A");
    vi.setSystemTime(AHORA + 121_000);
    const res = await evento(s, NUEVO[1]);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "unknown_code" });
    const e = await ver(s, id);
    expect(e.estado).toBe("expirado");
    expect(e.capturas).toEqual([{ boton: "A", codigo: NUEVO[0] }]);
  });

  it("gateway inválido o revocado → 401 y no captura", async () => {
    const s = await preparar();
    const id = await iniciar(s);
    expect((await evento(s, NUEVO[0], `Bearer ${"c".repeat(64)}`)).status).toBe(401);
    await s.f.as("dueno").mutation(api.actualizarDispositivo, { dispositivoId: s.dispositivoId, activo: false });
    const res = await evento(s, NUEVO[0]);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthorized" });
    expect((await ver(s, id)).capturas).toEqual([]);
  });

  it("iniciar otro emparejamiento cancela el anterior; sólo el nuevo captura", async () => {
    const s = await preparar();
    const a = await iniciar(s);
    const b = await iniciar(s, { nombre: "Otro" });
    expect((await ver(s, a)).estado).toBe("cancelado");
    await capturar(s, NUEVO[0], "A");
    expect((await ver(s, a)).capturas).toEqual([]);
    expect((await ver(s, b)).capturas).toHaveLength(1);
  });

  it("cancelar deja de capturar: vuelve 404 unknown_code", async () => {
    const s = await preparar();
    const id = await iniciar(s);
    await s.f.as("dueno").mutation(api.cancelar, { emparejamientoId: id });
    expect((await ver(s, id)).estado).toBe("cancelado");
    expect((await evento(s, NUEVO[0])).status).toBe(404);
    expect((await ver(s, id)).capturas).toEqual([]);
  });

  it("sin emparejamiento activo el comportamiento S4 no cambia (404 unknown_code)", async () => {
    const s = await preparar();
    const res = await evento(s, NUEVO[0]);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "unknown_code" });
  });

  it("guardarRemoto con los códigos capturados crea el control, cierra el emparejamiento y un botón crea llamado", async () => {
    const s = await preparar();
    const id = await iniciar(s, { tableId: s.mesa7, nombre: "Control capturado" });
    for (const [i, c] of NUEVO.entries()) await capturar(s, c, "ABCD"[i] as Boton);
    await s.f.as("dueno").mutation(api.guardarRemoto, {
      nombre: "Control capturado", tableId: s.mesa7, botones: botonesDe(NUEVO), emparejamientoId: id,
    });
    expect((await s.f.as("dueno").query(api.remotos, {})).find((r) => r.nombre === "Control capturado")?.botones.map((b) => b.codigo)).toEqual(NUEVO);
    expect((await ver(s, id)).estado).toBe("completo");
    const res = await evento(s, NUEVO[1]);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, estado: "creado" });
    expect(await llamados(s)).toMatchObject([{ motivo: "quiero_pedir", origen: "dispositivo" }]);
  });
});

describe("emparejamiento: permisos y validación (S7)", () => {
  it("sin settings.manage se rechaza iniciar, cancelar y ver, sin cambios", async () => {
    const s = await preparar();
    const id = await iniciar(s);
    for (const rol of ["mozo", "cocina"] as const) {
      await expectRejectedUnchanged(s.f, s.f.as(rol).mutation(api.iniciar, { nombre: "X", tableId: s.mesa8 }), "FORBIDDEN", MSG.noPermission);
      await expectRejectedUnchanged(s.f, s.f.as(rol).mutation(api.cancelar, { emparejamientoId: id }), "FORBIDDEN", MSG.noPermission);
      await expectError(s.f.as(rol).query(api.emparejamiento, { emparejamientoId: id }), "FORBIDDEN", MSG.noPermission);
    }
    expect((await ver(s, id)).estado).toBe("activo");
  });

  it("valida nombre, mesa y control como guardarRemoto; no deja filas ni cancela el activo", async () => {
    const s = await preparar();
    const id = await iniciar(s);
    await expectRejectedUnchanged(s.f, s.f.as("dueno").mutation(api.iniciar, { nombre: "  ", tableId: s.mesa8 }), "INVALID_INPUT", NOMBRE);
    await expectRejectedUnchanged(s.f, s.f.as("dueno").mutation(api.iniciar, { nombre: "x".repeat(61), tableId: s.mesa8 }), "INVALID_INPUT", NOMBRE);
    const { id: remotoId } = await s.f.as("dueno").mutation(api.guardarRemoto, { nombre: "R", tableId: s.mesa7, botones: botonesDe(OTRO) });
    await s.f.as("dueno").mutation(api.eliminarRemoto, { remotoId });
    await expectRejectedUnchanged(s.f, s.f.as("dueno").mutation(api.iniciar, { nombre: "X", tableId: s.mesa8, remotoId }), "NOT_FOUND");
    expect((await ver(s, id)).estado).toBe("activo");
  });

  it("audita (waiterRemotes.pair, entidad waiterPairings) al iniciar y al cancelar", async () => {
    const s = await preparar();
    const id = await iniciar(s);
    await s.f.as("dueno").mutation(api.cancelar, { emparejamientoId: id });
    const filas = await s.f.t.run((ctx) => ctx.db.query("auditLog").collect());
    expect(filas.filter((a) => a.accion === "waiterRemotes.pair" && a.entidad === "waiterPairings" && a.entidadId === String(id))).toHaveLength(2);
  });
});
