// @vitest-environment edge-runtime
import { createHash } from "node:crypto";
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import type { Id } from "./_generated/dataModel";
import { setup } from "./_test/access.fixture";

type Args = { secreto: string; codigo: string };
type Resultado = { estado: string };
const registrar = makeFunctionReference<"mutation", Args, Resultado>("llamadores:registrarEvento");

async function preparar() {
  const f = await setup();
  const secreto = "a".repeat(64);
  const { tableId, sessionId } = await f.t.run(async (ctx) => {
    const tableId = await ctx.db.insert("tables", { numero: 7, qrId: "7".repeat(32), activa: true });
    const sessionId = await ctx.db.insert("tableSessions", {
      tableId, estado: "abierta", comensales: 2, abiertaPor: f.users.dueno, abiertaEn: Date.now(),
    });
    const remoteId = await ctx.db.insert("waiterRemotes", { nombre: "Control mesa 7", tableId, activo: true, creadoEn: Date.now() });
    await ctx.db.insert("waiterRemoteButtons", {
      remoteId, boton: "A", codigo: "3182D4", motivo: "pedir_cuenta", activo: true,
    });
    await ctx.db.insert("waiterDevices", {
      nombre: "Gateway test", secretoHash: createHash("sha256").update(secreto).digest("hex"), activo: true, creadoEn: Date.now(),
    });
    return { tableId, sessionId };
  });
  return { f, secreto, tableId, sessionId };
}

describe("llamador físico RF", () => {
  it("autentica el gateway, resuelve el código y crea un waiterCall de dispositivo", async () => {
    const s = await preparar();
    const r = await s.f.t.mutation(registrar, { secreto: s.secreto, codigo: "3182D4" });
    expect(r).toEqual({ estado: "creado" });
    const calls = await s.f.t.run((ctx) => ctx.db.query("waiterCalls").collect());
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      sessionId: s.sessionId, tableId: s.tableId, motivo: "pedir_cuenta",
      origen: "dispositivo", estado: "activo",
    });
    expect(calls[0].accesoId).toBeUndefined();
  });

  it("rechaza un secreto incorrecto sin crear llamados", async () => {
    const s = await preparar();
    expect(await s.f.t.mutation(registrar, { secreto: "b".repeat(64), codigo: "3182D4" })).toEqual({ estado: "no_autorizado" });
    expect(await s.f.t.run((ctx) => ctx.db.query("waiterCalls").collect())).toEqual([]);
  });

  it("ignora un código RF que no fue configurado", async () => {
    const s = await preparar();
    expect(await s.f.t.mutation(registrar, { secreto: s.secreto, codigo: "FFFFFF" })).toEqual({ estado: "sin_configurar" });
    expect(await s.f.t.run((ctx) => ctx.db.query("waiterCalls").collect())).toEqual([]);
  });

  it("deduplica un motivo activo y aplica antirrebote", async () => {
    const s = await preparar();
    expect(await s.f.t.mutation(registrar, { secreto: s.secreto, codigo: "3182D4" })).toEqual({ estado: "creado" });
    expect(await s.f.t.mutation(registrar, { secreto: s.secreto, codigo: "3182D4" })).toEqual({ estado: "repetido" });
    expect(await s.f.t.run((ctx) => ctx.db.query("waiterCalls").collect())).toHaveLength(1);
  });
});
