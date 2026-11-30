import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { audit } from "./_lib/audit";
import { DEFAULT_CONFIGURACION } from "./_lib/configuracion";
import { accessError } from "./_lib/errors";
import {
  MENSAJES_RESERVA,
  OCUPAN,
  assertTransicion,
  crearReserva,
  franjasDeFecha,
  getReservas,
  parseFecha,
  validarConfigReservas,
  type ConfigReservas,
} from "./_lib/reservas";
import { authMutation, authQuery, type AuthMutationCtx } from "./_lib/wrappers";

/**
 * Reservas, panel side (docs/features/reservas.md S2 S6 S7 S8, ADR-012). Everything needs
 * `reservations.manage`. The staff sees the phone but never the diner's link token.
 */

const vista = (r: Doc<"reservations">) => ({
  id: r._id,
  fecha: r.fecha,
  hora: r.hora,
  inicioEn: r.inicioMs,
  personas: r.personas,
  nombre: r.nombre,
  telefono: r.telefono,
  observaciones: r.observaciones ?? null,
  estado: r.estado,
  origen: r.origen,
  llegadaEn: r.llegadaEn ?? null,
  canceladaEn: r.canceladaEn ?? null,
  noPresentadaEn: r.noPresentadaEn ?? null,
});

const resumen = (r: Doc<"reservations">) => ({ estado: r.estado, personas: r.personas, fecha: r.fecha, hora: r.hora });

/** The agenda of a date: its franjas with cupo and places taken, and every reservation by hour. */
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
      franjas: franjasDeFecha(cfg, args.fecha).map((f) => ({
        hora: f.hora,
        cupo: f.cupo,
        ocupadas: reservas.filter((r) => r.hora === f.hora && OCUPAN.includes(r.estado)).reduce((a, r) => a + r.personas, 0),
      })),
      reservas: reservas.map(vista),
    };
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
    return vista(r);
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
  return vista(despues);
}

/** S7 S8: the party arrived (also before the franja): `confirmada` → `finalizada`; the automatic no-show then leaves it alone. */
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

/** S8 R4: staff marks a no-show by hand, once the franja has started; the cupo is freed. */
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

/** S2: the franjas and settings (defaults when none are stored). */
export const configuracion = authQuery({
  args: {},
  permission: "reservations.manage",
  handler: async (ctx) => getReservas(ctx),
});

/** S2: replaces the franjas and settings; validated whole, creates the settings row if missing. */
export const guardarConfiguracion = authMutation({
  args: {
    franjas: v.array(v.object({ dia: v.number(), hora: v.string(), cupo: v.number() })),
    toleranciaMin: v.number(),
    ventanaDias: v.number(),
    limitePorTelefono: v.number(),
  },
  permission: "reservations.manage",
  handler: async (ctx, args) => {
    const nueva: ConfigReservas = {
      franjas: args.franjas.map(({ dia, hora, cupo }) => ({ dia, hora, cupo })),
      toleranciaMin: args.toleranciaMin,
      ventanaDias: args.ventanaDias,
      limitePorTelefono: args.limitePorTelefono,
    };
    const error = validarConfigReservas(nueva);
    if (error !== null) throw accessError("INVALID_INPUT", error);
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
