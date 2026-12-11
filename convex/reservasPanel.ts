import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { audit } from "./_lib/audit";
import { DEFAULT_CONFIGURACION, getConfiguracion } from "./_lib/configuracion";
import { accessError } from "./_lib/errors";
import {
  MENSAJES_RESERVA,
  assertTransicion,
  conflictoDeConfig,
  crearReserva,
  OCUPAN,
  RESERVADAS,
  rangoDeMes,
  getReservas,
  mesasDeReserva,
  parseFecha,
  resumenReserva,
  validarConfigReservas,
  type ConfigReservas,
} from "./_lib/reservas";
import { authMutation, authQuery, type AuthMutationCtx } from "./_lib/wrappers";

/**
 * Reservas, panel side (docs/features/reservas.md S2 S6 S7 S8, ADR-012). Everything needs
 * `reservations.manage`. The staff sees the phone but never the diner's link token.
 */

const vista = (r: Doc<"reservations">, cfg: ConfigReservas) => ({
  id: r._id,
  fecha: r.fecha,
  hora: r.hora,
  inicioEn: r.inicioMs,
  personas: r.personas,
  mesas: mesasDeReserva(r, cfg),
  nombre: r.nombre,
  telefono: r.telefono,
  observaciones: r.observaciones ?? null,
  estado: r.estado,
  origen: r.origen,
  llegadaEn: r.llegadaEn ?? null,
  canceladaEn: r.canceladaEn ?? null,
  noPresentadaEn: r.noPresentadaEn ?? null,
});

const resumen = resumenReserva;

/** The agenda of a date: the nightly window, the night's tables (total and occupied) and every reservation with its tables, and every reservation by hour. */
export const agenda = authQuery({
  args: { fecha: v.string() },
  permission: "reservations.manage",
  handler: async (ctx, args) => {
    if (parseFecha(args.fecha) === null) throw accessError("INVALID_INPUT", MENSAJES_RESERVA.fecha);
    const cfg = await getReservas(ctx);
    const reservas = (
      await ctx.db
        .query("reservations")
        .withIndex("by_fecha_hora", (q) => q.eq("fecha", args.fecha))
        .collect()
    ).sort((a, b) => (a.hora < b.hora ? -1 : a.hora > b.hora ? 1 : a._creationTime - b._creationTime));
    return {
      fecha: args.fecha,
      desde: cfg.desde,
      hasta: cfg.hasta,
      mesas: cfg.mesas,
      mesasOcupadas: reservas.filter((r) => OCUPAN.includes(r.estado)).reduce((a, r) => a + mesasDeReserva(r, cfg), 0),
      reservas: reservas.map((r) => vista(r, cfg)),
    };
  },
});

/** The reservations of a "YYYY-MM" month, by date and hour: a range over the `fecha` prefix of `by_fecha_hora`, so any month is cheap. */
async function reservasDelMes(ctx: Parameters<typeof getReservas>[0], mes: string) {
  const rango = rangoDeMes(mes);
  if (rango === null) throw accessError("INVALID_INPUT", MENSAJES_RESERVA.mes);
  return ctx.db
    .query("reservations")
    .withIndex("by_fecha_hora", (q) => q.gte("fecha", rango.desde).lt("fecha", rango.hasta))
    .collect();
}

/** reservas-historial S2 S3 S5: the month's totals and, per day with reserved tables, its tables and people. Rows are counted by `estado` (RESERVADAS / llegaron / no se presentaron / canceladas). */
export const mes = authQuery({
  args: { mes: v.string() },
  permission: "reservations.manage",
  handler: async (ctx, args) => {
    const cfg = await getReservas(ctx);
    const totales = { mesas: 0, personas: 0, llegaron: 0, noSePresentaron: 0, canceladas: 0 };
    const porDia = new Map<string, { fecha: string; mesas: number; personas: number }>();
    for (const r of await reservasDelMes(ctx, args.mes)) {
      if (r.estado === "finalizada") totales.llegaron += 1;
      if (r.estado === "no_presentada") totales.noSePresentaron += 1;
      if (r.estado === "cancelada") totales.canceladas += 1;
      if (!RESERVADAS.includes(r.estado)) continue;
      const mesas = mesasDeReserva(r, cfg);
      totales.mesas += mesas;
      totales.personas += r.personas;
      const dia = porDia.get(r.fecha) ?? { fecha: r.fecha, mesas: 0, personas: 0 };
      dia.mesas += mesas;
      dia.personas += r.personas;
      porDia.set(r.fecha, dia);
    }
    return { mes: args.mes, totales, dias: [...porDia.values()] };
  },
});

/** reservas-historial S4: one row per reservation of the month, only fields the agenda already shows to the same permission. */
export const exportarMes = authQuery({
  args: { mes: v.string() },
  permission: "reservations.manage",
  handler: async (ctx, args) => {
    const cfg = await getReservas(ctx);
    const filas = (await reservasDelMes(ctx, args.mes)).map((r) => {
      const { fecha, hora, nombre, telefono, personas, mesas, estado, origen } = vista(r, cfg);
      return { fecha, hora, nombre, telefono, personas, mesas, estado, origen };
    });
    return { mes: args.mes, filas };
  },
});

/** S6: a phone booking loaded by staff. Skips the phone limit, never the cupo (R2). */
export const crear = authMutation({
  args: {
    fecha: v.string(),
    hora: v.string(),
    personas: v.number(),
    nombre: v.string(),
    telefono: v.string(),
    observaciones: v.optional(v.string()),
  },
  permission: "reservations.manage",
  handler: async (ctx, args) => {
    const { id } = await crearReserva(ctx, args, { origen: "staff", creadaPor: ctx.user._id });
    const r = (await ctx.db.get(id))!;
    await audit(ctx, { accion: "reservations.create", entidad: "reservations", id, antes: null, despues: resumen(r) });
    return vista(r, await getReservas(ctx));
  },
});

type Cambio = { estado: Doc<"reservations">["estado"]; campos: Partial<Doc<"reservations">>; accion: "reservations.arrive" | "reservations.cancel" | "reservations.noShow" };

async function mover(ctx: AuthMutationCtx, id: Doc<"reservations">["_id"], cambio: (r: Doc<"reservations">, now: number) => Cambio) {
  const r = await ctx.db.get(id);
  if (r === null) throw accessError("NOT_FOUND");
  const c = cambio(r, Date.now());
  assertTransicion(r.estado, c.estado);
  await ctx.db.patch(id, { estado: c.estado, ...c.campos });
  const despues = (await ctx.db.get(id))!;
  await audit(ctx, { accion: c.accion, entidad: "reservations", id, antes: resumen(r), despues: resumen(despues) });
  return vista(despues, await getReservas(ctx));
}

/** S7 S8: the party arrived (also before the chosen time): `confirmada` → `finalizada`; the automatic no-show then leaves it alone. */
export const marcarLlegada = authMutation({
  args: { reservationId: v.id("reservations") },
  permission: "reservations.manage",
  handler: (ctx, args) =>
    mover(ctx, args.reservationId, (_r, now) => ({ estado: "finalizada", campos: { llegadaEn: now }, accion: "reservations.arrive" })),
});

/** S8 R1: staff cancels a pending or confirmed reservation; the cupo is freed. */
export const cancelar = authMutation({
  args: { reservationId: v.id("reservations") },
  permission: "reservations.manage",
  handler: (ctx, args) =>
    mover(ctx, args.reservationId, (_r, now) => ({ estado: "cancelada", campos: { canceladaEn: now }, accion: "reservations.cancel" })),
});

/** S8 R4: staff marks a no-show by hand, once the chosen time has come; the cupo is freed. */
export const marcarNoPresentada = authMutation({
  args: { reservationId: v.id("reservations") },
  permission: "reservations.manage",
  handler: (ctx, args) =>
    mover(ctx, args.reservationId, (r, now) => {
      assertTransicion(r.estado, "no_presentada");
      if (now < r.inicioMs) throw accessError("CONFLICT", MENSAJES_RESERVA.noPresentadaAntes);
      return { estado: "no_presentada", campos: { noPresentadaEn: now }, accion: "reservations.noShow" };
    }),
});

/** S2 S13: the nightly window, mesas, personas por mesa and settings (defaults when none are stored). */
export const configuracion = authQuery({
  args: {},
  permission: "reservations.manage",
  handler: async (ctx) => getReservas(ctx),
});

/** S2 S13: replaces the window, mesas, personas por mesa and settings (legacy `franjas` and `cupo` are dropped); validated whole, creates the settings row if missing. */
export const guardarConfiguracion = authMutation({
  args: {
    desde: v.string(),
    hasta: v.string(),
    mesas: v.number(),
    personasPorMesa: v.number(),
    toleranciaMin: v.number(),
    ventanaDias: v.number(),
    limitePorTelefono: v.number(),
  },
  permission: "reservations.manage",
  handler: async (ctx, args) => {
    const nueva: ConfigReservas = {
      desde: args.desde,
      hasta: args.hasta,
      mesas: args.mesas,
      personasPorMesa: args.personasPorMesa,
      toleranciaMin: args.toleranciaMin,
      ventanaDias: args.ventanaDias,
      limitePorTelefono: args.limitePorTelefono,
    };
    const error = validarConfigReservas(nueva);
    if (error !== null) throw accessError("INVALID_INPUT", error);
    const conflicto = await conflictoDeConfig(ctx, nueva, (await getConfiguracion(ctx)).zonaHoraria, Date.now());
    if (conflicto !== null) throw accessError("CONFLICT", conflicto);
    const antes = await getReservas(ctx);
    const id = await escribir(ctx, nueva);
    await audit(ctx, { accion: "configuracion.reservas", entidad: "configuracion", id, antes, despues: nueva });
    return nueva;
  },
});

/** Writes the settings, creating the row with the bar defaults if missing. */
async function escribir(ctx: MutationCtx, reservas: ConfigReservas) {
  const row = await ctx.db.query("configuracion").first();
  if (row === null) return ctx.db.insert("configuracion", { ...DEFAULT_CONFIGURACION, reservas });
  await ctx.db.patch(row._id, { reservas });
  return row._id;
}
