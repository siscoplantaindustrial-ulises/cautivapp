import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { encolarAviso } from "./avisos";
import { effectivePermissions } from "./permissions";

/** llamar-mozo: reasons, limits and shared helpers of waiter calls (S1 S3 S5 S6 S8). */

export const MOTIVOS = ["pedir_cuenta", "quiero_pedir", "necesito_algo", "otro"] as const;
export type Motivo = (typeof MOTIVOS)[number];

/** S1: texto of "otro" up to 80 characters. */
export const TEXTO_MAX = 80;
/** S5: 1 call every 30 seconds per access. */
export const LLAMADO_ESPERA_MS = 30_000;

export const MOTIVO_ROTULO: Record<Motivo, string> = {
  pedir_cuenta: "Pedir la cuenta",
  quiero_pedir: "Quiero pedir",
  necesito_algo: "Necesito algo",
  otro: "Otro",
};

export const LLAMADOS_MSG = {
  texto: `El texto de "Otro" es obligatorio y tiene hasta ${TEXTO_MAX} caracteres; los demás motivos no llevan texto.`,
  muySeguido: "Ya llamaste hace poco. Esperá unos segundos antes de volver a llamar.",
  noActivo: "Ese llamado ya no está pendiente.",
} as const;

/** S3 R1: a call is active while `activo` (a "Voy" closes it as `atendido`). */
export async function llamadosActivosDe(db: DatabaseReader, sessionId: Id<"tableSessions">) {
  return db
    .query("waiterCalls")
    .withIndex("by_session_estado", (q) => q.eq("sessionId", sessionId).eq("estado", "activo"))
    .collect();
}

/** S8: active calls of a session for the Mis mesas card: count and motivos (texto only for "otro"), oldest first. */
export async function resumenLlamados(db: DatabaseReader, sessionId: Id<"tableSessions">) {
  const activos = (await llamadosActivosDe(db, sessionId)).sort((a, b) => a.creadoEn - b.creadoEn);
  return {
    llamados: activos.length,
    // pago-en-mesa S16: `pagoId` (additive, only on payment-request llamados) lets the screen tell them apart without reading the texto.
    llamadosMotivos: activos.map((c) => ({ motivo: c.motivo, texto: c.texto ?? null, ...(c.pagoId !== undefined ? { pagoId: c.pagoId } : {}) })),
  };
}

/** S6 R3: closing a table cancels its active calls. */
export async function cancelarLlamadosDeSesion(
  ctx: Pick<MutationCtx, "db">,
  sessionId: Id<"tableSessions">,
  ahora: number,
) {
  for (const c of await llamadosActivosDe(ctx.db, sessionId)) {
    await ctx.db.patch(c._id, { estado: "cancelado", canceladoEn: ahora });
  }
}

/** S8 L2: every active member whose effective permissions include `calls.attend`. */
async function atiendenLlamados(ctx: Pick<MutationCtx, "db">) {
  const users: Id<"users">[] = [];
  for (const m of await ctx.db.query("memberships").collect()) {
    if (m.estado !== "activa" || m.userId === undefined) continue;
    const role = await ctx.db.get(m.roleId);
    if (role !== null && effectivePermissions(role, m).has("calls.attend")) users.push(m.userId);
  }
  return users;
}

/**
 * S8: push to everyone who attends calls. R5 of avisos: place and motivo only, never the
 * free text. One call = one clave, so each recipient gets it once.
 */
export async function avisarLlamado(
  ctx: MutationCtx,
  llamado: Pick<Doc<"waiterCalls">, "_id" | "motivo">,
  mesaNumero: number,
) {
  await encolarAviso(
    ctx,
    {
      clave: `llamado.nuevo:${llamado._id}`,
      titulo: "Llamado de mesa",
      cuerpo: `Mesa ${mesaNumero} · ${MOTIVO_ROTULO[llamado.motivo]}`,
      url: "/mozo",
    },
    await atiendenLlamados(ctx),
  );
}

/**
 * pago-en-mesa S16 (L13): the waiter notice of a diner's efectivo / tarjeta payment request. It is a
 * call like any other (motivo `otro`, answerable with "Voy") that carries `pagoId` and the texto
 * "Quiere pagar con efectivo: $ X". No `accesoId`: it does not count for the diner's 30 s call limit.
 * R5 of avisos: the push names the place and the medio, never the amount.
 */
export async function llamarPorPago(
  ctx: MutationCtx,
  a: { sessionId: Id<"tableSessions">; tableId: Id<"tables">; mesaNumero: number; pagoId: Id<"payments">; medioTexto: string; totalTexto: string },
): Promise<Id<"waiterCalls">> {
  const id = await ctx.db.insert("waiterCalls", {
    sessionId: a.sessionId,
    tableId: a.tableId,
    motivo: "otro",
    texto: `Quiere pagar con ${a.medioTexto}: ${a.totalTexto}`,
    origen: "pantalla",
    estado: "activo",
    pagoId: a.pagoId,
    creadoEn: Date.now(),
  });
  await encolarAviso(
    ctx,
    {
      clave: `llamado.pago:${a.pagoId}`,
      titulo: "Llamado de mesa",
      cuerpo: `Mesa ${a.mesaNumero} · Quiere pagar con ${a.medioTexto}`,
      url: "/mozo",
    },
    await atiendenLlamados(ctx),
  );
  return id;
}

/**
 * S17: the request was confirmed (`atendido`, by the waiter who collected) or cancelled (`cancelado`):
 * its call stops asking for the waiter. A call a waiter already answered with "Voy" stays as it is.
 */
export async function resolverLlamadoDePago(
  ctx: Pick<MutationCtx, "db">,
  pagoId: Id<"payments">,
  como: { estado: "atendido"; userId: Id<"users"> } | { estado: "cancelado" },
): Promise<void> {
  const ahora = Date.now();
  for (const c of await ctx.db.query("waiterCalls").withIndex("by_pago", (q) => q.eq("pagoId", pagoId)).collect()) {
    if (c.estado !== "activo") continue;
    await ctx.db.patch(
      c._id,
      como.estado === "atendido" ? { estado: "atendido", atendidoPor: como.userId, atendidoEn: ahora } : { estado: "cancelado", canceladoEn: ahora },
    );
  }
}
