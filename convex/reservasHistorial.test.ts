// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MENSAJES_RESERVA } from "./_lib/reservas";
import { MSG, expectRejectedUnchanged, setup, type Fixture } from "./_test/access.fixture";
import { AHORA, panel, configurar } from "./_test/reservas.helper";

/** reservas-historial T1 S2-S5: month view totals, per-day tables and the CSV export data. */
const historial = {
  mes: makeFunctionReference<"query">("reservasPanel:mes"),
  exportarMes: makeFunctionReference<"query">("reservasPanel:exportarMes"),
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
});
afterEach(() => vi.useRealTimers());

type Estado = "pendiente" | "confirmada" | "rechazada" | "cancelada" | "finalizada" | "no_presentada";
let n = 0;
const poner = (f: Fixture, fecha: string, estado: Estado, personas: number, over: Record<string, unknown> = {}) =>
  f.t.run((ctx) => {
    n += 1;
    return ctx.db.insert("reservations", {
      fecha,
      hora: "20:00",
      inicioMs: Date.parse(`${fecha}T20:00:00-03:00`),
      personas,
      nombre: `Cliente ${n}`,
      telefono: `+54110000${String(n).padStart(4, "0")}`,
      estado,
      token: String(n).padStart(32, "0"),
      origen: "publico",
      ...over,
    });
  });

async function listo() {
  const f = await setup();
  await configurar(f); // 2 personas por mesa
  return f;
}

describe("mes: totales y días", () => {
  it("cuenta como reservadas confirmada, finalizada y no_presentada; ignora pendiente y rechazada", async () => {
    const f = await listo();
    await poner(f, "2026-10-05", "confirmada", 4); // 2 mesas
    await poner(f, "2026-10-05", "finalizada", 5); // 3 mesas
    await poner(f, "2026-10-05", "no_presentada", 2); // 1 mesa
    await poner(f, "2026-10-05", "cancelada", 8);
    await poner(f, "2026-10-05", "pendiente", 6);
    await poner(f, "2026-10-05", "rechazada", 6);
    const r = await f.as("encargado").query(historial.mes, { mes: "2026-10" });
    expect(r).toEqual({
      mes: "2026-10",
      totales: { mesas: 6, personas: 11, llegaron: 1, noSePresentaron: 1, canceladas: 1 },
      dias: [{ fecha: "2026-10-05", mesas: 6, personas: 11 }],
    });
  });

  it("usa las mesas guardadas; sin ellas, ceil(personas / personasPorMesa actual)", async () => {
    const f = await listo();
    await poner(f, "2026-10-10", "confirmada", 5, { mesas: 1 });
    await poner(f, "2026-10-10", "confirmada", 5); // ceil(5/2) = 3
    const r = await f.as("encargado").query(historial.mes, { mes: "2026-10" });
    expect(r.totales).toMatchObject({ mesas: 4, personas: 10 });
    expect(r.dias).toEqual([{ fecha: "2026-10-10", mesas: 4, personas: 10 }]);
  });

  it("límites del mes: incluye el 1 y el último día; excluye el último día del mes anterior y el 1 del siguiente", async () => {
    const f = await listo();
    await poner(f, "2026-09-30", "confirmada", 2);
    await poner(f, "2026-10-01", "confirmada", 2);
    await poner(f, "2026-10-31", "finalizada", 4);
    await poner(f, "2026-11-01", "confirmada", 2);
    const r = await f.as("encargado").query(historial.mes, { mes: "2026-10" });
    expect(r.dias).toEqual([
      { fecha: "2026-10-01", mesas: 1, personas: 2 },
      { fecha: "2026-10-31", mesas: 2, personas: 4 },
    ]);
    expect(r.totales).toEqual({ mesas: 3, personas: 6, llegaron: 1, noSePresentaron: 0, canceladas: 0 });
    // diciembre → enero y febrero bisiesto
    await poner(f, "2027-12-31", "confirmada", 2);
    await poner(f, "2028-01-01", "confirmada", 2);
    await poner(f, "2028-02-29", "confirmada", 2);
    await poner(f, "2028-03-01", "confirmada", 2);
    expect((await f.as("encargado").query(historial.mes, { mes: "2027-12" })).dias).toEqual([{ fecha: "2027-12-31", mesas: 1, personas: 2 }]);
    expect((await f.as("encargado").query(historial.mes, { mes: "2028-02" })).dias).toEqual([{ fecha: "2028-02-29", mesas: 1, personas: 2 }]);
  });

  it("varios días ordenados por fecha; un mes vacío devuelve ceros y sin días; cualquier mes pasado se puede pedir", async () => {
    const f = await listo();
    await poner(f, "2020-03-20", "confirmada", 2);
    await poner(f, "2020-03-02", "confirmada", 6);
    const r = await f.as("encargado").query(historial.mes, { mes: "2020-03" });
    expect(r.dias).toEqual([
      { fecha: "2020-03-02", mesas: 3, personas: 6 },
      { fecha: "2020-03-20", mesas: 1, personas: 2 },
    ]);
    expect(await f.as("encargado").query(historial.mes, { mes: "2019-01" })).toEqual({
      mes: "2019-01",
      totales: { mesas: 0, personas: 0, llegaron: 0, noSePresentaron: 0, canceladas: 0 },
      dias: [],
    });
  });

  it("las canceladas y el resto no aparecen como día si no hay reservadas", async () => {
    const f = await listo();
    await poner(f, "2026-10-07", "cancelada", 4);
    await poner(f, "2026-10-07", "pendiente", 4);
    const r = await f.as("encargado").query(historial.mes, { mes: "2026-10" });
    expect(r.dias).toEqual([]);
    expect(r.totales.canceladas).toBe(1);
  });

  it("rechaza un mes inválido", async () => {
    const f = await listo();
    for (const mes of ["2026-13", "2026-00", "2026-1", "26-10", "2026-10-01", ""]) {
      await expectRejectedUnchanged(f, () => f.as("encargado").query(historial.mes, { mes }), "INVALID_INPUT", MENSAJES_RESERVA.mes);
    }
  });
});

describe("exportarMes", () => {
  it("una fila por reserva del mes (todos los estados), por fecha y hora, solo con los campos que ya ve la agenda", async () => {
    const f = await listo();
    await poner(f, "2026-10-09", "cancelada", 3, { nombre: "Zeta", hora: "21:00", telefono: "+541100000001" });
    await poner(f, "2026-10-02", "finalizada", 5, { nombre: "Alfa", mesas: 4, origen: "staff", observaciones: "ventana", telefono: "+541100000002" });
    await poner(f, "2026-10-09", "confirmada", 2, { nombre: "Beta", telefono: "+541100000003" });
    await poner(f, "2026-09-30", "confirmada", 2);
    await poner(f, "2026-11-01", "confirmada", 2);
    const r = await f.as("encargado").query(historial.exportarMes, { mes: "2026-10" });
    expect(r).toEqual({
      mes: "2026-10",
      filas: [
        { fecha: "2026-10-02", hora: "20:00", nombre: "Alfa", telefono: "+541100000002", personas: 5, mesas: 4, estado: "finalizada", origen: "staff" },
        { fecha: "2026-10-09", hora: "20:00", nombre: "Beta", telefono: "+541100000003", personas: 2, mesas: 1, estado: "confirmada", origen: "publico" },
        { fecha: "2026-10-09", hora: "21:00", nombre: "Zeta", telefono: "+541100000001", personas: 3, mesas: 2, estado: "cancelada", origen: "publico" },
      ],
    });
    expect(JSON.stringify(r)).not.toContain("token");
    // cada campo exportado existe en la vista de la agenda para ese día
    const agenda = await f.as("encargado").query(panel.agenda, { fecha: "2026-10-09" });
    for (const fila of r.filas.filter((x: { fecha: string }) => x.fecha === "2026-10-09")) {
      const a = agenda.reservas.find((x: { nombre: string }) => x.nombre === fila.nombre);
      for (const k of Object.keys(fila)) expect(a).toHaveProperty(k, fila[k]);
    }
  });

  it("rechaza un mes inválido", async () => {
    const f = await listo();
    await expectRejectedUnchanged(f, () => f.as("encargado").query(historial.exportarMes, { mes: "2026-1" }), "INVALID_INPUT", MENSAJES_RESERVA.mes);
  });
});

describe("permisos", () => {
  it("sin reservations.manage se rechaza igual que la agenda", async () => {
    const f = await listo();
    await poner(f, "2026-10-05", "confirmada", 4);
    for (const q of [historial.mes, historial.exportarMes]) {
      await expectRejectedUnchanged(f, () => f.as("cocina").query(q, { mes: "2026-10" }), "FORBIDDEN", MSG.noPermission);
      await expectRejectedUnchanged(f, () => f.t.query(q, { mes: "2026-10" }), "UNAUTHENTICATED");
    }
    await expectRejectedUnchanged(f, () => f.as("cocina").query(panel.agenda, { fecha: "2026-10-05" }), "FORBIDDEN", MSG.noPermission);
  });
});
