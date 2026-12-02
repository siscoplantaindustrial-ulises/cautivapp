import { makeFunctionReference } from "convex/server";
import { DEFAULT_CONFIGURACION } from "../_lib/configuracion";
import type { Fixture } from "./access.fixture";

/** Function references of the reservas backend. */
export const reservas = {
  disponibilidad: makeFunctionReference<"query">("reservas:disponibilidad"),
  crear: makeFunctionReference<"mutation">("reservas:crear"),
  porToken: makeFunctionReference<"query">("reservas:porToken"),
  cancelar: makeFunctionReference<"mutation">("reservas:cancelar"),
};
export const avisos = {
  suscribir: makeFunctionReference<"mutation">("reservasAvisos:suscribir"),
  desuscribir: makeFunctionReference<"mutation">("reservasAvisos:desuscribir"),
  estado: makeFunctionReference<"query">("reservasAvisos:estado"),
  recordar: makeFunctionReference<"mutation">("reservasAvisos:recordar"),
};
export const panel = {
  agenda: makeFunctionReference<"query">("reservasPanel:agenda"),
  crear: makeFunctionReference<"mutation">("reservasPanel:crear"),
  marcarLlegada: makeFunctionReference<"mutation">("reservasPanel:marcarLlegada"),
  cancelar: makeFunctionReference<"mutation">("reservasPanel:cancelar"),
  marcarNoPresentada: makeFunctionReference<"mutation">("reservasPanel:marcarNoPresentada"),
  configuracion: makeFunctionReference<"query">("reservasPanel:configuracion"),
  guardarConfiguracion: makeFunctionReference<"mutation">("reservasPanel:guardarConfiguracion"),
};

/** Wall-clock time in Buenos Aires (UTC-3). 2026-11-19 is a Thursday (dia 4). */
export const ar = (fechaHora: string) => Date.parse(`${fechaHora}:00-03:00`);
export const AHORA = ar("2026-11-19T12:00");

/** Nightly window used by the tests: 20:00-22:00 every day, cupo of 15 tables per night, 2 people per table (T9). */
export const CONFIG = { desde: "20:00", hasta: "22:00", mesas: 15, personasPorMesa: 2, toleranciaMin: 15, ventanaDias: 30, limitePorTelefono: 2 };

export async function configurar(f: Fixture, reservasCfg: typeof CONFIG = CONFIG) {
  await f.t.run((ctx) => ctx.db.insert("configuracion", { ...DEFAULT_CONFIGURACION, reservas: reservasCfg }));
}

export const RESERVA = { fecha: "2026-11-19", hora: "20:00", personas: 4, nombre: "Ana Pérez", telefono: "11 5555-1234" };

export const todas = (f: Fixture) => f.t.run((ctx) => ctx.db.query("reservations").collect());
