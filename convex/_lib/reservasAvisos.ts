import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import { encolarAviso } from "./avisos";
import { effectivePermissions } from "./permissions";
import { diaDeSemana, inicioDeFranja, parseFecha } from "./reservas";

/** reservas S9 (L3): the day-of reminder goes out at 12:00 bar time. */
export const HORA_RECORDATORIO = "12:00";

const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

/** "Jue 19/11" for a "YYYY-MM-DD" date. */
export function rotuloCorto(fecha: string): string {
  const p = parseFecha(fecha)!;
  return `${DIAS[diaDeSemana(p)]} ${String(p[2]).padStart(2, "0")}/${String(p[1]).padStart(2, "0")}`;
}

export const personasTexto = (n: number) => `${n} ${n === 1 ? "persona" : "personas"}`;

/** Active members holding `reservations.manage` (the owner included). */
async function encargadosDeReservas(ctx: Pick<QueryCtx, "db">) {
  const users: Id<"users">[] = [];
  for (const m of await ctx.db.query("memberships").collect()) {
    if (m.estado !== "activa" || m.userId === undefined) continue;
    const role = await ctx.db.get(m.roleId);
    if (role !== null && effectivePermissions(role, m).has("reservations.manage")) users.push(m.userId);
  }
  return users;
}

/**
 * S9 (L3): staff push for every new reservation, public or phone. Same queue and dedup as every
 * aviso (`reserva.nueva:<id>`); only subscribed staff with push on receive it (RF2).
 */
export async function avisarReservaNueva(
  ctx: MutationCtx,
  r: Pick<Doc<"reservations">, "_id" | "fecha" | "hora" | "personas" | "nombre">,
) {
  await encolarAviso(
    ctx,
    {
      clave: `reserva.nueva:${r._id}`,
      titulo: "Reserva nueva",
      cuerpo: `${rotuloCorto(r.fecha)} · ${r.hora} · ${personasTexto(r.personas)} · ${r.nombre}`,
      url: "/panel/reservas",
    },
    await encargadosDeReservas(ctx),
  );
}

/**
 * S9 (L3): the instant of the reminder, 12:00 bar time on the reservation day; null when it already
 * passed (a booking made from 12:00 on the same day) or is not before the reservation time.
 */
export function momentoRecordatorio(r: Pick<Doc<"reservations">, "fecha" | "inicioMs">, zona: string, nowMs: number) {
  const cuando = inicioDeFranja(r.fecha, HORA_RECORDATORIO, zona);
  return cuando <= nowMs || cuando >= r.inicioMs ? null : cuando;
}

/** S9 (L3): schedules the reminder at its moment, if there is one. */
export async function programarRecordatorio(
  ctx: MutationCtx,
  r: Pick<Doc<"reservations">, "_id" | "fecha" | "inicioMs">,
  zona: string,
  nowMs: number,
) {
  const cuando = momentoRecordatorio(r, zona, nowMs);
  if (cuando === null) return;
  await ctx.scheduler.runAt(cuando, internal.reservasAvisos.recordar, { recordId: r._id });
}

const PUSH_HOSTS = ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"];
const PUSH_SUFFIXES = [".notify.windows.com", ".push.apple.com"];

/**
 * C3: whether `endpoint` is https on a real Web Push service (FCM, Mozilla autopush, WNS, Apple), never an
 * arbitrary or internal host: the server posts to this URL to deliver the reminder.
 */
export function endpointPushPermitido(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  const host = url.hostname.toLowerCase();
  const hostOk = PUSH_HOSTS.includes(host) || PUSH_SUFFIXES.some((s) => host.endsWith(s) && host.length > s.length);
  return url.protocol === "https:" && hostOk && url.username === "" && url.password === "" && (url.port === "" || url.port === "443");
}
