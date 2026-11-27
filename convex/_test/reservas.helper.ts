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

/** Franjas used by the tests: 20:00 on every day but Monday (dia 1, no reservations); Thursday also 21:30 and 23:00. */
export const FRANJAS = [0, 2, 3, 4, 5, 6].map((dia) => ({ dia, hora: "20:00", cupo: 40 })).concat([
  { dia: 4, hora: "21:30", cupo: 40 },
  { dia: 4, hora: "23:00", cupo: 40 },
]);
export const CONFIG = { franjas: FRANJAS, toleranciaMin: 15, ventanaDias: 30, limitePorTelefono: 2 };

export async function configurar(f: Fixture, reservasCfg: typeof CONFIG = CONFIG) {
  await f.t.run((ctx) => ctx.db.insert("configuracion", { ...DEFAULT_CONFIGURACION, reservas: reservasCfg }));
}

export const RESERVA = { fecha: "2026-11-19", hora: "20:00", personas: 4, nombre: "Ana Pérez", telefono: "11 5555-1234" };

export const todas = (f: Fixture) => f.t.run((ctx) => ctx.db.query("reservations").collect());
