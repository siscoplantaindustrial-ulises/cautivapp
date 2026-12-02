import { v } from "convex/values";
import { asociarReserva, desasociarReserva, reservasLibresDeHoy } from "./_lib/reservasMesa";
import { authMutation, authQuery } from "./_lib/wrappers";

/**
 * Reservas T5 (docs/features/reservas.md S6): the waiter links one of today's reservations to a table
 * session. Whoever can open tables (`tables.open`) can link it; the phone is only shown to whoever
 * also manages reservations.
 */

/** Today's `confirmada` reservations (bar time) not linked yet: hora, nombre and personas; `telefono` only with `reservations.manage`. */
export const delDia = authQuery({
  args: {},
  permission: "tables.open",
  handler: async (ctx) => {
    const conTelefono = ctx.permissions.has("reservations.manage");
    return (await reservasLibresDeHoy(ctx.db, Date.now())).map((r) => ({
      id: r._id,
      hora: r.hora,
      nombre: r.nombre,
      personas: r.personas,
      ...(conTelefono ? { telefono: r.telefono } : {}),
    }));
  },
});

/** S6: the party sat before the table was linked: links today's reservation to an already open session. */
export const asociar = authMutation({
  args: { sessionId: v.id("tableSessions"), reservationId: v.id("reservations") },
  permission: "tables.open",
  handler: async (ctx, args) => {
    await asociarReserva(ctx, args.sessionId, args.reservationId);
    return null;
  },
});

/** S6: takes the reservation off an open session while no host discount is applied (it goes back to `confirmada`). */
export const desasociar = authMutation({
  args: { sessionId: v.id("tableSessions") },
  permission: "tables.open",
  handler: async (ctx, args) => {
    await desasociarReserva(ctx, args.sessionId);
    return null;
  },
});
